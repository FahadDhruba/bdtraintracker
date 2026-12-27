"""Bring TrainKothay's timetable and delay figures into data/bd.

TrainKothay agreed to share this data. The input is one file:
https://trainkothay.com/api/v1/trains/profiles

Rows typed from the official timetable are never changed. Only rows whose
source is TrainKothay are replaced. See scripts/README.md for the steps.
"""

import csv
from difflib import SequenceMatcher
import json
import math
from pathlib import Path
import re
import sys

from bangladesh import DATA, DAYS, ROOT, rows, running

SOURCE = 'TrainKothay'
# A listed train may no longer run. Ask for recent recorded journeys.
MIN_RUNS = 3
TYPES = {
    'intercity': 'intercity',
    'mail': 'mail',
    'express': 'mail',
    'mail_express': 'mail',
    'commuter': 'commuter',
}
# Same place under two names, or listed far from its real position.
SAME = {'Bottoli': 'CTG', 'Atrai': 'AHG', 'Jagannathgonj Bazar': 'JGB'}
# Listed two kilometres from the railway. Both timed trains place it halfway
# between Bhangura and Chatmohar.
PLACES = {'Guakhara': (89.32019, 24.20003)}
# These calls allow no time for the seven kilometres from Barakhata.
SKIP = {('455', 'Baura'), ('456', 'Baura')}
WORDS = {
    'Ml': 'Mail',
    'Com': 'Commuter',
    'Rajsahi': 'Rajshahi',
    'Rohonpur': 'Rohanpur',
    'Raj': 'Rajshahi',
    'Univ': 'University',
    'bazar': 'Bazar',
    'Cantt': 'Cantonment',
    'Jn': 'Junction',
}


def km(a, b):
    return math.hypot((a[0] - b[0]) * 102, (a[1] - b[1]) * 111)


def alike(a, b):
    def plain(s):
        s = re.sub(r'\b(jn|junction|railway|rail|station|halt)\b', '', s.lower())
        s = re.sub(r'রেলওয়ে|রেল|স্টেশন|ষ্টেশন|জংশন', '', s)
        return re.sub(r'[\s.,()-]', '', s)

    a, b = plain(a), plain(b)
    return SequenceMatcher(None, a, b).ratio() if a and b else 0


def tidy(name):
    return ' '.join(WORDS.get(w, w) for w in name.split())


def service_name(name):
    # Remove direction words and times: the route already shows them.
    return tidy(re.sub(r'\b(Up|Dn|Down|\d\d:\d\d)\b', '', name))


def osm_stations(cache):
    found = []
    for e in json.loads((cache / 'stations.json').read_text(encoding='utf-8'))['elements']:
        c, tags = e.get('center', e), e['tags']
        names = [tags[k].split(',')[0] for k in ('name:en', 'name:bn', 'name') if tags.get(k)]
        found.append((f'osm:{e["type"][0]}{e["id"]}', (c['lon'], c['lat']), names))
    return found


def new_code(name, partner, used):
    letters = re.sub('[^A-Z]', '', name.upper())
    choices = [partner] if re.fullmatch('[A-Z]{3}', partner) else []
    choices += [letters[0] + a + b for i, a in enumerate(letters[1:], 1) for b in letters[i + 1 :]]
    return next(c for c in choices if c not in used)


class Stations:
    def __init__(self, known, osm):
        self.rows, self.osm, self.seen = known, osm, {}

    def code(self, stop):
        key = stop['code'], stop['name']
        if key not in self.seen:
            self.seen[key] = self.find(stop)
        return self.seen[key]

    def find(self, stop):
        if stop['name'] in SAME:
            return SAME[stop['name']]
        at = PLACES.get(stop['name'], (stop['lng'], stop['lat']))
        name, bangla = tidy(stop['name']), re.sub(r'\s*জং$', '', stop['name_bn'].strip())
        ranked = []
        for r in self.rows:
            distance = km(at, (float(r['lon']), float(r['lat'])))
            score = max(alike(name, r['name_en']), alike(bangla, r['name_bn']))
            if distance < 0.3 or (distance < 9 and score >= 0.88):
                ranked.append((distance, r['code']))
        if ranked:
            return min(ranked)[1]
        position = 'approximate' if stop['name'] in PLACES else SOURCE.lower()
        near = [
            (km(at, p), ref, p)
            for ref, p, names in self.osm
            if km(at, p) < 2
            and max((max(alike(name, n), alike(bangla, n)) for n in names), default=0) > 0.7
        ]
        if near:
            _, position, at = min(near)
        code = new_code(name, stop['code'], {r['code'] for r in self.rows})
        self.rows.append(
            dict(
                code=code,
                name_en=name.removesuffix(' Junction'),
                name_bn=bangla,
                role='J' if name.endswith(' Junction') else '',
                lon=round(at[0], 5),
                lat=round(at[1], 5),
                position=position,
            )
        )
        return code


def write(name, items):
    with (DATA / name).open('w', encoding='utf-8', newline='') as f:
        out = csv.DictWriter(f, items[0].keys(), lineterminator='\n')
        out.writeheader()
        out.writerows(items)


def calls_of(train, stations):
    calls = []
    for s in train['stops']:
        if (train['train_number'], s['name']) in SKIP:
            continue
        arrive = s.get('arrival') or s['departure']
        call = stations.code(s), arrive, s.get('departure') or arrive
        # Two names for one place would make a stop of zero length.
        if calls and calls[-1][0] == call[0]:
            calls[-1] = call[0], calls[-1][1], call[2]
        else:
            calls.append(call)
    running(calls)
    return calls


def update(source, asof):
    listed = json.loads(Path(source).read_text(encoding='utf-8'))['data']
    trains = [t for t in rows('trains.csv') if t['source'] != SOURCE]
    ours = {t['number'] for t in trains}
    stops = [s for s in rows('stops.csv') if s['number'] in ours]
    stations = Stations(rows('stations.csv'), osm_stations(ROOT / '.cache' / 'bd'))
    late = []
    for t in sorted(listed, key=lambda t: (len(t['train_number']), t['train_number'])):
        number, stats = t['train_number'], t.get('stats') or {}
        runs = stats.get('runs') or 0
        if number not in ours:
            if t.get('service_status') or runs < MIN_RUNS or not number.isdigit():
                continue
            local = re.search(r'\b(Local|Mixed)\b', t['train_name'])
            trains.append(
                dict(
                    number=number,
                    name_en=service_name(t['train_name']),
                    name_bn=t['train_name_bn'].strip(),
                    type='local' if local else TYPES[t['category']],
                    off_day=' '.join(DAYS[d] for d in t['off_days']),
                    timing='published',
                    source=SOURCE,
                    note='',
                )
            )
            for i, (code, arrive, depart) in enumerate(calls_of(t, stations), 1):
                stops.append(dict(number=number, seq=i, station=code, arrive=arrive, depart=depart))
        if runs >= 5:
            late.append(
                dict(
                    number=number,
                    runs=runs,
                    average_late=stats['avg_delay_minutes'],
                    on_time=stats['on_time_pct'],
                    asof=asof,
                )
            )
    write('trains.csv', trains)
    write('stops.csv', stops)
    used = {s['station'] for s in stops}
    write('stations.csv', [s for s in stations.rows if s['code'] in used])
    write('punctuality.csv', late)
    print('Trains', len(trains), 'Stations', len(used), 'Delay figures', len(late))


if __name__ == '__main__':
    update(sys.argv[1], sys.argv[2])
