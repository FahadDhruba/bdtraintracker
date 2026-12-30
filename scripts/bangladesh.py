"""Build the Bangladesh map data from reviewed CSV files and OpenStreetMap.

data/bd holds the timetable. .cache/bd holds the OSM extracts fetched by
fetch-osm.sh. See scripts/README.md for the steps.
"""

from collections import Counter
import csv
import json
import os
from pathlib import Path
import pickle
import sys

from shapely import prepare
from shapely.geometry import LineString, Point
from shapely.ops import polygonize, unary_union

# Timetable 54 took effect on this date.
EFFECTIVE = '2025-03-10'
ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data' / 'bd'
DAYS = ('Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat')
CATEGORIES = {'intercity': 'IC', 'mail': 'ML', 'commuter': 'CM', 'local': 'LC'}


def rows(name, folder=DATA):
    with (folder / name).open(encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def outline(relation):
    # Join the outer member ways into closed rings, keeping river islands.
    outer = [
        LineString([(p['lon'], p['lat']) for p in m['geometry']])
        for m in relation['members']
        if m['type'] == 'way' and m['role'] != 'inner' and len(m.get('geometry', ())) > 1
    ]
    return unary_union(list(polygonize(unary_union(outer))))


def read(cache, name):
    return json.loads((Path(cache) / f'{name}.json').read_text(encoding='utf-8'))['elements']


def divisions(cache):
    # The download area also covers a few Indian divisions.
    found = {
        e['tags']['name:en'].removesuffix(' Division'): outline(e)
        for e in read(cache, 'divisions')
        if e['tags'].get('name:en', '').endswith(' Division')
        and e['tags']['name:en'] != 'Presidency Division'
    }
    if len(found) != 8:
        raise ValueError('Expected the eight divisions of Bangladesh')
    return found


def rails(cache):
    country = outline(read(cache, 'country')[0]).buffer(0.004)
    prepare(country)
    ways, refs, coords = [], Counter(), {}
    for w in read(cache, 'ways'):
        tags, ids, pts = w['tags'], w['nodes'], w['geometry']
        if tags.get('usage') in ('industrial', 'military', 'test') or len(ids) < 2:
            continue
        if not all(country.contains(Point(p['lon'], p['lat'])) for p in (pts[0], pts[-1])):
            continue
        service = tags.get('service')
        cost = 2.8 if service in ('siding', 'spur', 'yard', 'safety_siding') else 1
        if service == 'crossover':
            cost = 1.4
        flags = int(tags.get('bridge', 'no') != 'no')
        flags |= 2 * int(tags.get('tunnel', 'no') != 'no')
        ways.append((list(ids), cost, flags))
        refs.update(ids)
        refs[ids[0]] += 1
        refs[ids[-1]] += 1
        coords.update((n, (p['lon'], p['lat'])) for n, p in zip(ids, pts))
    print('Rail nodes', len(coords), 'ways', len(ways))
    return ways, refs, coords


def clock(text):
    h, m = text.split(':')
    value = int(h) * 60 + int(m)
    if not (len(text) == 5 and 0 <= int(h) < 24 and 0 <= int(m) < 60):
        raise ValueError('Invalid time ' + text)
    return value


def running(calls):
    """Count minutes from midnight on the day a train starts.

    Times in the timetable have no date, so an earlier clock means midnight.
    A jump of over seven hours is far more likely to be a typing mistake.
    """
    result, last = [], None
    for code, arrive, depart in calls:
        stop = [code]
        for text in (arrive, depart):
            value = clock(text)
            while last is not None and value < last:
                value += 1440
            if last is not None and value - last > 420:
                raise ValueError(f'{code} {text} is out of order')
            last = value
            stop.append(value)
        result.append(stop)
    return result


def schedule(folder=DATA):
    stations = {s['code']: s for s in rows('stations.csv', folder)}
    calls = {}
    for s in rows('stops.csv', folder):
        group = calls.setdefault(s['number'], [])
        if int(s['seq']) != len(group) + 1:
            raise ValueError(f'Train {s["number"]} is missing a stop')
        if s['station'] not in stations:
            raise ValueError('Unknown station ' + s['station'])
        group.append((s['station'], s['arrive'], s['depart']))
    trains = []
    for t in rows('trains.csv', folder):
        # Some trains rest on two days, written as "Fri Sat".
        mask = 127 - sum(1 << DAYS.index(day) for day in set(t['off_day'].split()))
        stops = running(calls.pop(t['number']))
        stats = [[None, 0, None, 0, 0, None] for _ in stops]
        trains.append([t['number'], t['name_en'], CATEGORIES[t['type']], mask, stops, stats])
    if calls:
        raise ValueError('Stops without a train: ' + ', '.join(calls))
    return stations, trains


def punctuality(folder=DATA):
    # Runs, average minutes late and share on time, as counted by TrainKothay.
    return {
        r['number']: [int(r['runs']), int(r['average_late']), int(r['on_time']), r['asof']]
        for r in rows('punctuality.csv', folder)
    }


def expected(stops, usual):
    """Spread one average delay over a route, for the estimated positions.

    We know only one average for each train. Trains here leave late and lose
    more time on the way, so begin at half the average and end just above it.
    Real averages for each station should replace this when we have them.
    """
    runs, late = usual[:2]
    begin, end = stops[0][2], stops[-1][1]
    if late < 5 or end <= begin:
        return None
    result = []
    for i, (_, arrive, depart) in enumerate(stops):
        a, d = (round(late * (0.5 + 0.65 * (m - begin) / (end - begin))) for m in (arrive, depart))
        result.append([a, runs if i else 0, d, runs if i < len(stops) - 1 else 0, 0, None])
    return result


def measured(folder=DATA):
    """Read usual delays at each stop from scripts/trips.py, once we have them."""
    result = {}
    if (folder / 'usual.csv').exists():
        for r in rows('usual.csv', folder):
            key = int(r['seq']) - 1, r['event']
            result.setdefault(r['number'], {})[key] = int(r['late']), int(r['runs'])
    return result


def delays(trains, usual, known):
    """Prefer delays measured at each stop to one average for the train."""
    result = {}
    for number, _, _, _, stops, _ in trains:
        if number in known:
            calls = known[number]
            result[number] = [
                [
                    *calls.get((i, 'arrive'), (None, 0)),
                    *calls.get((i, 'depart'), (None, 0)),
                    0,
                    None,
                ]
                for i in range(len(stops))
            ]
        elif number in usual and (guess := expected(stops, usual[number])):
            result[number] = guess
    return result


def build(cache, work, out, asof):
    stations, trains = schedule()
    areas = divisions(cache)

    def division(p):
        return min(areas, key=lambda name: areas[name].distance(p))

    work.mkdir(parents=True, exist_ok=True)
    points = {}
    for code, s in stations.items():
        x, y = float(s['lon']), float(s['lat'])
        points[code] = [
            x,
            y,
            s['name_en'],
            '',
            '',
            division(Point(x, y)),
            s['name_bn'],
            s['role'],
            '',
        ]

    def save(name, value):
        (work / f'{name}.json').write_text(json.dumps(value, ensure_ascii=False))

    save('stations', points)
    usual = punctuality()
    save(
        'schedules',
        dict(
            trains=trains,
            asof=asof,
            since=EFFECTIVE,
            recent={},
            usual=usual,
            expected=delays(trains, usual, measured()),
        ),
    )
    save('intervals', {})
    # tracks.py reads the network from the working folder.
    with (work / 'rail-cache.pickle').open('wb') as f:
        pickle.dump((*rails(cache), []), f, protocol=5)
    import pack
    import tracks

    cwd = Path.cwd()
    os.chdir(work)
    tracks.routes(work)
    os.chdir(cwd)
    pack.build(work, out)


if __name__ == '__main__':
    build(ROOT / '.cache' / 'bd', ROOT / '.cache' / 'bd' / 'work', Path(sys.argv[1]), sys.argv[2])
