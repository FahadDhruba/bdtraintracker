"""Collect past trips from TrainKothay, to train the delay model.

    python -m scripts.collect lists data/trips
    python -m scripts.collect trips data/trips [most]
    python -m scripts.collect convert data/trips

Run this only with TrainKothay's permission. The records are for training, not
for the website, so keep the files private. The script reads only addresses
that robots.txt allows, one at a time. It stops when the site refuses, and
never tries to get around it.
"""

from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import sys
import time
import urllib.error
import urllib.request
from urllib.robotparser import RobotFileParser

from scripts.bangladesh import rows
from scripts.trips import Event, Trip, clean, minute, timetable, write

SITE = 'https://trainkothay.com'
API = SITE + '/api/v1/trains/'
AGENT = 'rail-map-build'
PAUSE = 1.5
DHAKA = timezone(timedelta(hours=6))
LISTS = 'trainkothay-lists.jsonl'
STOPS = 'trainkothay-stops.jsonl'


class Refused(Exception):
    """The site does not want this request. Stop, and ask its owner."""


class Client:
    def __init__(self):
        self.last = 0.0
        self.rules = RobotFileParser()
        self.rules.parse(self.load(SITE + '/robots.txt').splitlines())

    def load(self, url):
        time.sleep(max(0, self.last + PAUSE - time.monotonic()))
        self.last = time.monotonic()
        request = urllib.request.Request(url, headers={'User-Agent': AGENT})
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read().decode('utf-8')

    def json(self, path):
        url = API + path
        if not self.rules.can_fetch(AGENT, url):
            raise Refused(f'robots.txt does not allow {url}')
        for attempt in range(3):
            try:
                answer = json.loads(self.load(url))
                return answer.get('data') if answer.get('success') else None
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return None
                if error.code in (401, 403, 429):
                    raise Refused(f'{error.code} from {url}') from error
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
                pass
            time.sleep(10 * (attempt + 1))
        raise Refused(f'No answer from {url}')


def load(path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]


def add(path, item):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('a', encoding='utf-8') as f:
        f.write(json.dumps(item, ensure_ascii=False) + '\n')


def lists(folder):
    """Ask for the past trips of every train on our map."""
    client, today = Client(), time.strftime('%Y-%m-%d')
    done = {r['number'] for r in load(folder / LISTS) if r['asked'] == today}
    for train in rows('trains.csv'):
        if (number := train['number']) not in done:
            runs = client.json(f'{number}/runs?limit=100') or []
            add(folder / LISTS, dict(number=number, asked=today, runs=runs))


def finished(folder):
    """Every completed trip, once. Predicted trips are not records."""
    found = {}
    for item in load(folder / LISTS):
        for run in item['runs']:
            if run['status'] == 'completed' and not run.get('data_source') and run['run_id'] > 0:
                found[run['run_id']] = item['number'], run['journey_date']
    return found


def trips(folder, most):
    client = Client()
    done = {r['run_id'] for r in load(folder / STOPS)}
    # Oldest first, because the site forgets trips after about a month.
    waiting = sorted((day, run) for run, (_, day) in finished(folder).items() if run not in done)
    for _, run in waiting[:most]:
        answer = client.json(f'runs/{run}/stops') or []
        stops = answer if isinstance(answer, list) else answer.get('stops') or []
        add(folder / STOPS, dict(run_id=run, stops=stops))


def pair(stops, route, places):
    """Match its stations to ours by position, in travel order."""
    result, begin = {}, 0
    for i, stop in enumerate(stops):
        lon, lat = stop['station']['longitude'], stop['station']['latitude']
        away = [
            (math.hypot((places[c][0] - lon) * 102, (places[c][1] - lat) * 111), j)
            for j, (c, _, _) in enumerate(route)
            if j >= begin
        ]
        if away and min(away)[0] < 3:
            result[i] = min(away)[1]
            begin = result[i] + 1
    return result


def tapped(day, report):
    """When a passenger pressed the button, in minutes from the start date."""
    moment = datetime.fromisoformat(report['at']).astimezone(DHAKA)
    return minute(day, moment.replace(tzinfo=None).isoformat())


def prompt(taps, slack=0.5):
    """Keep the taps made when the train was there: {(stop, event): minute}.

    People often tap several past stations at once. Keep as many taps as a real
    train could have run. A late tap is far more common than an early one, so
    when two disagree, trust the one for the later station.
    """
    order = sorted(taps, reverse=True)
    best = []
    for i, key in enumerate(order):
        booked, at = taps[key]
        size, after = 0, None
        for j in range(i):
            later, then = taps[order[j]]
            if best[j][0] > size and at + slack * (later - booked) <= then:
                size, after = best[j][0], j
        best.append((size + 1, after))
    kept = {}
    i = max(range(len(best)), key=lambda i: best[i][0], default=None)
    while i is not None:
        kept[order[i]] = taps[order[i]][1]
        i = best[i][1]
    return kept


def trip(number, day, stops, route, places, counts=None):
    counts = Counter() if counts is None else counts
    result = Trip(day, number)
    matches = pair(stops, route, places)
    last = before = None
    taps, delays = {}, {}
    for i, stop in enumerate(stops):
        text = stop.get('scheduled_arrival') if i else stop.get('scheduled_departure')
        if not text:
            continue
        booked = minute(day, f'{day}T{text}')
        while last is not None and booked < last:
            booked += 1440
        last = booked
        late = stop.get('delay_minutes')
        # Two taps in a row hardly ever give the same delay. An exact repeat
        # without a tap is probably filled in, so do not count it as a record.
        copied = late is not None and late == before
        before = before if late is None else late
        if i not in matches or (i == 0) != (matches[i] == 0):
            continue
        j = matches[i]
        reports = {}
        if j and stop.get('reported_arrival'):
            reports[j, 'arrive'] = route[j][1], tapped(day, stop['reported_arrival'])
        if j < len(route) - 1 and stop.get('reported_departure'):
            reports[j, 'depart'] = route[j][2], tapped(day, stop['reported_departure'])
        taps |= reports
        kind = 'arrive' if j else 'depart'
        if late is None or (j, kind) in reports:
            continue
        if copied:
            counts['copied from the stop before'] += 1
            continue
        # Its booked time can differ from ours, so keep the real time.
        delays[j, kind] = booked + late
    good = prompt(taps)
    counts['tapped'] += len(taps)
    counts['tapped too late'] += len(taps) - len(good)
    # A tap says when we learnt the time. For the rest, assume it was at once.
    times = [(key, at, 'passenger') for key, at in good.items()]
    times += [(key, at, 'partner') for key, at in delays.items()]
    for (j, kind), at, source in sorted(times):
        ours = route[j][1 if kind == 'arrive' else 2]
        result.events[j + 1, kind] = Event(ours, at - ours, at, source)
    return result


def convert(folder):
    from datetime import date

    table = timetable()
    places = {s['code']: (float(s['lon']), float(s['lat'])) for s in rows('stations.csv')}
    runs, result, counts = finished(folder), [], Counter()
    for item in load(folder / STOPS):
        number, day = runs[item['run_id']]
        found = trip(number, date.fromisoformat(day), item['stops'], table[number], places, counts)
        kept = clean(found)
        counts['trips'] += 1
        counts['without any time'] += not found.events
        counts['dropped as unclear'] += bool(found.events and not kept.events)
        counts['times'] += len(found.events)
        counts['times dropped'] += len(found.events) - len(kept.events)
        if kept.events:
            result.append(kept)
    result.sort(key=lambda t: (t.day, t.number))
    write(folder / 'trainkothay.csv', result)
    print(dict(counts))


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ('lists', 'trips', 'convert'):
        sys.exit(__doc__)
    folder = Path(sys.argv[2])
    if sys.argv[1] == 'lists':
        lists(folder)
    elif sys.argv[1] == 'trips':
        trips(folder, int(sys.argv[3]) if len(sys.argv) > 3 else None)
    else:
        convert(folder)


if __name__ == '__main__':
    main()
