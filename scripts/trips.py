"""Read and write trip records, and work out how late each train usually is.

A trip file is a CSV with one row for each arrival or departure. All times are
Bangladesh time with the full date, so a stop after midnight cannot end up on
the wrong day. See docs/predictions.md.

    python -m scripts.trips check data/trips
    python -m scripts.trips usual data/trips data/bd/usual.csv
"""

from collections import defaultdict
import csv
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
import sys

import numpy as np

from scripts.bangladesh import rows, schedule

FIELDS = ('date', 'number', 'seq', 'station', 'event', 'booked', 'actual', 'seen', 'source')
# Where a time came from. Each needs permission from whoever holds the data.
SOURCES = ('railway', 'sms', 'partner', 'passenger', 'made-up')
MADE_UP = 'made-up'
FEWEST = 5
RECENT = 60
EARLIEST, LATEST = -60, 24 * 60


@dataclass
class Event:
    booked: int
    late: int
    # Minute when we learnt the time. A forecast may only use what it had seen.
    seen: int
    source: str


@dataclass
class Trip:
    """One run. Minutes count from midnight on the date the train started."""

    day: date
    number: str
    events: dict[tuple[int, str], Event] = field(default_factory=dict)


def stops():
    result = defaultdict(list)
    for row in rows('stops.csv'):
        result[row['number']].append(row['station'])
    return dict(result)


def timetable():
    # Station, arrival and departure in minutes from midnight on the start date.
    return {t[0]: t[4] for t in schedule()[1]}


def partners(table):
    """Guess which train a train set worked before, for example 759 before 760.

    Such pairs share a train set on many railways. Bangladesh Railway does not
    publish this, so check each pair before showing it to anyone.
    """
    result = {}
    for number, stops in table.items():
        if not number.isdigit():
            continue
        for other in (int(number) - 1, int(number) + 1):
            before = table.get(str(other))
            if int(number) // 2 == other // 2 or not before:
                continue
            if before[-1][0] != stops[0][0] or before[0][0] != stops[-1][0]:
                continue
            # Its last arrival before this departure, today or on an earlier day.
            days = max(0, -(-(before[-1][1] - stops[0][2] + 30) // 1440))
            if stops[0][2] + 1440 * days - before[-1][1] <= 14 * 60:
                result[number] = (str(other), days)
    return result


def minute(day, text):
    moment = datetime.fromisoformat(text)
    if moment.tzinfo:
        raise ValueError('Use Bangladesh time without an offset')
    return round((moment - datetime(day.year, day.month, day.day)).total_seconds() / 60)


def stamp(day, minutes):
    moment = datetime(day.year, day.month, day.day) + timedelta(minutes=int(minutes))
    return moment.isoformat(timespec='minutes')


def parse(row, routes):
    day = date.fromisoformat(row['date'])
    seq, event, route = int(row['seq']), row['event'], routes.get(row['number'])
    if route is None:
        raise ValueError('Unknown train')
    if not 1 <= seq <= len(route) or route[seq - 1] != row['station']:
        raise ValueError('Station is not at this place on the route')
    if event not in ('arrive', 'depart'):
        raise ValueError('Event must be arrive or depart')
    if (event == 'arrive' and seq == 1) or (event == 'depart' and seq == len(route)):
        raise ValueError('No such event at the end of the route')
    if row['source'] not in SOURCES:
        raise ValueError('Unknown source')
    booked, actual, seen = (minute(day, row[k]) for k in ('booked', 'actual', 'seen'))
    if not 0 <= booked < 3 * 1440:
        raise ValueError('Booked time does not belong to this date')
    if not EARLIEST <= actual - booked <= LATEST:
        raise ValueError('Delay is not believable. Check the date')
    if seen < actual - 2:
        raise ValueError('Seen before it happened')
    return day, seq, event, Event(booked, actual - booked, seen, row['source'])


def read(path, routes=None):
    """Return the trips in a file or folder, and the rows we left out."""
    routes = routes or stops()
    path = Path(path)
    files = sorted(path.glob('*.csv')) if path.is_dir() else [path]
    if not files:
        raise ValueError(f'No trip files in {path}')
    trips, rejected = {}, []
    for file in files:
        with file.open(encoding='utf-8', newline='') as f:
            reader = csv.DictReader(f)
            if tuple(reader.fieldnames or ()) != FIELDS:
                raise ValueError(f'{file.name} needs the columns {",".join(FIELDS)}')
            for line, row in enumerate(reader, 2):
                try:
                    day, seq, kind, event = parse(row, routes)
                except (TypeError, ValueError) as error:
                    rejected.append((file.name, line, str(error)))
                    continue
                trip = trips.setdefault((day, row['number']), Trip(day, row['number']))
                # Two reports of one event: the later one is a correction.
                old = trip.events.get((seq, kind))
                if old is None or event.seen >= old.seen:
                    trip.events[seq, kind] = event
    result = []
    for key in sorted(trips):
        trip = trips[key]
        trip.events = dict(sorted(trip.events.items()))
        times = [e.booked + e.late for e in trip.events.values()]
        if any(b < a for a, b in zip(times, times[1:], strict=False)):
            rejected.append((trip.number, trip.day.isoformat(), 'Times go backwards'))
            continue
        result.append(trip)
    sources = {e.source for t in result for e in t.events.values()}
    if MADE_UP in sources and len(sources) > 1:
        raise ValueError('Made-up trips are mixed with real ones')
    return result, rejected


def clean(trip, fastest=0.6, cost=0.005):
    """Drop times that a real train could not have run, and keep the rest.

    Keep as many times as possible while each follows from the one before it.
    A sudden change in delay counts against a time, so a lone wrong value goes
    but a long hold that later stations confirm stays. If fewer than half the
    times agree, nobody can tell which are right, so drop the whole trip.
    """
    events = list(trip.events.items())
    best = []
    for i, (_, b) in enumerate(events):
        score, before = 1, None
        for j, (_, a) in enumerate(events[:i]):
            gap = b.booked - a.booked
            change = b.late - a.late
            if gap + change < fastest * gap:
                continue
            value = best[j][0] + 1 - cost * abs(change)
            if value > score:
                score, before = value, j
        best.append((score, before))
    keep = []
    i = max(range(len(best)), key=lambda i: best[i][0], default=None)
    while i is not None:
        keep.append(i)
        i = best[i][1]
    chosen = [events[i] for i in reversed(keep)] if 2 * len(keep) > len(events) else []
    return Trip(trip.day, trip.number, dict(chosen))


def write(path, trips, routes=None):
    routes = routes or stops()
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8', newline='') as f:
        out = csv.writer(f, lineterminator='\n')
        out.writerow(FIELDS)
        for t in trips:
            for (seq, kind), e in t.events.items():
                times = (stamp(t.day, m) for m in (e.booked, e.booked + e.late, e.seen))
                station = routes[t.number][seq - 1]
                out.writerow([t.day, t.number, seq, station, kind, *times, e.source])


def made_up(trips):
    return any(e.source == MADE_UP for t in trips for e in t.events.values())


def usual(trips, before=None):
    """Median delay at every stop: {number: {(seq, event): (minutes, runs)}}.

    The median ignores the odd trip that ran ten hours late. With `before`,
    use only the trips known by then.
    """
    since = before - timedelta(days=RECENT) if before else date.min
    delays = defaultdict(lambda: defaultdict(list))
    for trip in trips:
        # Yesterday's trip may still be running.
        if before and not since <= trip.day < before - timedelta(days=1):
            continue
        for key, event in trip.events.items():
            delays[trip.number][key].append(event.late)
    return {
        number: {
            key: (float(np.median(v)), len(v))
            for key, v in sorted(events.items())
            if len(v) >= FEWEST
        }
        for number, events in delays.items()
    }


def fill(known, length):
    """Usual delay on arrival and departure at each stop, or None if unknown.

    Stops with too few reports take a value between their neighbours.
    """
    if not known:
        return None
    where = [2 * (seq - 1) + (kind == 'depart') for seq, kind in known]
    values = np.interp(np.arange(2 * length), where, [v for v, _ in known.values()])
    return values.reshape(length, 2)


def save_usual(trips, path):
    if made_up(trips):
        raise ValueError('Never put made-up delays on the map')
    with Path(path).open('w', encoding='utf-8', newline='') as f:
        out = csv.writer(f, lineterminator='\n')
        out.writerow(['number', 'seq', 'event', 'late', 'runs'])
        for number, events in sorted(usual(trips).items()):
            for (seq, kind), (late, runs) in events.items():
                out.writerow([number, seq, kind, round(late), runs])


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ('check', 'usual'):
        sys.exit(__doc__)
    trips, rejected = read(sys.argv[2])
    print(len(trips), 'trips', sum(len(t.events) for t in trips), 'times')
    print(len(rejected), 'left out')
    for item in rejected[:20]:
        print(' ', *item)
    if sys.argv[1] == 'usual':
        save_usual(trips, sys.argv[3])


if __name__ == '__main__':
    main()
