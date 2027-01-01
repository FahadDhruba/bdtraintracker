"""Train a delay model on trip records and test it against simple estimates.

    python -m scripts.predict data/trips data/models
    python -m scripts.predict data/trips trial

A trial uses a shorter record to see how things are going. It saves nothing.
It learns from older trips and is tested on newer ones it never saw. The model
is saved only if it beats every simple estimate. See docs/predictions.md.
"""

from bisect import bisect_right
from collections import Counter
from datetime import timedelta
import json
import os
from pathlib import Path
import pickle
import sys

import numpy as np

from scripts.trips import fill, made_up, partners, read, timetable, usual

FEATURES = (
    'usual_here',  # usual delay at the station we predict
    'usual_growth',  # usual change since the last station we heard from
    'last_late',  # last known delay, missing before departure
    'last_age',  # minutes since that time
    'last_change',  # change between the last two known delays
    'ahead',  # booked minutes until this arrival
    'share',  # how far along the route it is
    'hour',
    'weekday',
    'month',
    'incoming_late',  # last known delay of the train that probably brings it
    'line_late',  # how much later than usual other trains run just now
)
SIMPLE = ('timetable', 'usual', 'carry')
QUANTILES = (0.1, 0.5, 0.9)
HORIZONS = (60, 180, 360, 720)
# The least history before a week can be used, days held back to set the
# range, days held back for the final test, and the least days to learn from.
FULL = (21, 14, 21, 14)
TRIAL = (7, 3, 6, 4)
CLOSE = (5, 10, 15)
MARGIN = 0.03


def carry(usual_here, usual_seen, last):
    """Add the usual change since the last known station to its delay."""
    return last + usual_here - usual_seen


class Reports:
    """Everything known at one moment, with nothing learnt later."""

    def __init__(self, trips, norms):
        self.trips = {(t.day, t.number): t for t in trips}
        self.excess = []
        for trip in trips:
            norm = norms.get(week(trip.day), {}).get(trip.number)
            if norm is None:
                continue
            midnight = trip.day.toordinal() * 1440
            for (seq, kind), e in trip.events.items():
                late = e.late - norm[seq - 1][int(kind == 'depart')]
                self.excess.append((midnight + e.seen, late, trip.day, trip.number))
        self.excess.sort(key=lambda row: row[0])
        self.times = [row[0] for row in self.excess]

    def known(self, day, number, now):
        trip = self.trips.get((day, number))
        if trip is None:
            return []
        return [(k, e) for k, e in trip.events.items() if e.seen <= now]

    def line(self, day, number, now):
        end = bisect_right(self.times, day.toordinal() * 1440 + now)
        begin = bisect_right(self.times, day.toordinal() * 1440 + now - 180)
        late = [r[1] for r in self.excess[begin:end] if r[3] != number]
        return float(np.median(late)) if len(late) >= FEWEST_NEARBY else np.nan


FEWEST_NEARBY = 5


def week(day):
    return day - timedelta(days=day.weekday())


def norms_by_week(trips, table):
    """Usual delays as they were known each Monday."""
    result = {}
    for monday in sorted({week(t.day) for t in trips}):
        known = usual(trips, before=monday)
        filled = {n: fill(v, len(table[n])) for n, v in known.items()}
        result[monday] = {n: v for n, v in filled.items() if v is not None}
    return result


def describe(reports, table, links, norm, day, number, target, now):
    """One row of FEATURES for the arrival at stop `target`, counted from 0."""
    stops = table[number]
    seen = [(k, e) for k, e in reports.known(day, number, now) if k[0] - 1 < target]
    here = norm[target][0]
    growth, last, age, change = 0, np.nan, np.nan, np.nan
    if seen:
        (seq, kind), event = seen[-1]
        growth = here - norm[seq - 1][int(kind == 'depart')]
        last, age = event.late, now - event.booked - event.late
        if len(seen) > 1:
            change = event.late - seen[-2][1].late
    incoming = np.nan
    if number in links:
        other, ago = links[number]
        before = reports.known(day - timedelta(days=ago), other, now + ago * 1440)
        if before:
            incoming = before[-1][1].late
    begin, arrive = stops[0][2], stops[target][1]
    return [
        here,
        growth,
        last,
        age,
        change,
        arrive - now,
        (arrive - begin) / max(stops[-1][1] - begin, 1),
        arrive / 60 % 24,
        day.weekday(),
        day.month,
        incoming,
        reports.line(day, number, now),
    ]


def covered(trips):
    """Leave out the thin days before regular collection began.

    Old trips come back almost empty, and a handful a day says little. Return
    the rest, and how many days have at least half as many trips as usual.
    """
    count = Counter(t.day for t in trips)
    enough = np.quantile(list(count.values()), 0.75) / 2 if count else 0
    good = [d for d, n in count.items() if n >= enough]
    first = min(good, default=None)
    return [t for t in trips if t.day >= first] if good else [], len(good)


def examples(trips, table, seed=0, moments=4, targets=6, history=FULL[0]):
    """Questions a passenger could ask: at this moment, how late will it be?"""
    rng = np.random.default_rng(seed)
    norms, links = norms_by_week(trips, table), partners(table)
    reports = Reports(trips, norms)
    first = trips[0].day + timedelta(days=history)
    x, y, days, sure = [], [], [], []
    for trip in trips:
        norm = norms[week(trip.day)].get(trip.number)
        if trip.day < first or norm is None:
            continue
        begin = table[trip.number][0][2]
        # Two hours ahead, and the moments when a new time came in.
        times = sorted({e.seen for e in trip.events.values()})
        chosen = rng.choice(times, min(moments, len(times)), replace=False)
        for now in (begin - 120, *(int(v) for v in chosen)):
            ahead = [
                (seq - 1, e)
                for (seq, kind), e in trip.events.items()
                if kind == 'arrive' and e.booked + e.late > now
            ]
            for i in sorted(rng.permutation(len(ahead))[:targets]):
                target, event = ahead[i]
                x.append(describe(reports, table, links, norm, trip.day, trip.number, target, now))
                y.append(event.late)
                days.append(trip.day.toordinal())
                sure.append(event.source != 'partner')
    return np.array(x, float), np.array(y, float), np.array(days), np.array(sure)


def simple(x):
    here, growth, last = x[:, 0], x[:, 1], x[:, 2]
    carried = np.where(np.isnan(last), here, carry(here, here - growth, last))
    guesses = {'timetable': np.zeros(len(x)), 'usual': here, 'carry': carried}
    return {k: np.maximum(v, overdue(x)) for k, v in guesses.items()}


def overdue(x):
    # A train that is still to come is at least this late already.
    return -x[:, FEATURES.index('ahead')]


def fit(x, y, days, hold=FULL[1]):
    # This table is small. More threads only wait for each other when something
    # else is running, which took minutes where one thread takes seconds.
    os.environ.setdefault('OMP_NUM_THREADS', '1')
    # Imported here so that reading trips does not need scikit-learn.
    from sklearn.ensemble import HistGradientBoostingRegressor

    settle = days > days.max() - hold
    base = simple(x)['carry']
    models = [
        # Learn only what carrying the last delay forward gets wrong.
        HistGradientBoostingRegressor(
            loss='quantile',
            quantile=q,
            max_iter=150,
            learning_rate=0.08,
            max_leaf_nodes=15,
            min_samples_leaf=60,
            l2_regularization=1,
            random_state=0,
        ).fit(x[~settle], (y - base)[~settle])
        for q in QUANTILES
    ]
    model = {'features': FEATURES, 'models': models, 'widen': 0.0}
    low, _, high = predict(model, x[settle])
    # Widen the range until it holds 80% of the trips kept back for this.
    miss = np.maximum(low - y[settle], y[settle] - high)
    model['widen'] = float(np.quantile(miss, 0.8))
    return model


def predict(model, x):
    """Early, likely and late estimates in minutes."""
    base = simple(x)['carry']
    guesses = np.sort([m.predict(x) + base for m in model['models']], axis=0)
    low, middle, high = np.maximum(guesses, overdue(x))
    low = np.maximum(np.minimum(low - model['widen'], middle), overdue(x))
    return low, middle, np.maximum(high + model['widen'], middle)


def judge(y, days, guesses, low, high, ahead, sure):
    """Compare average misses in minutes, and decide whether to use the model."""
    misses = {k: np.abs(v - y) for k, v in guesses.items()}
    average = {k: float(v.mean()) for k, v in misses.items()}
    best = min(SIMPLE, key=average.get)
    gains = [(misses[best] - misses['model'])[days == d].mean() for d in np.unique(days)]
    edges = (-np.inf, *HORIZONS, np.inf)
    parts = {}
    for a, b in zip(edges, edges[1:], strict=False):
        inside = (ahead > a) & (ahead <= b)
        if inside.any():
            name = f'over {a}' if b == np.inf else f'up to {b}'
            parts[name] = {k: round(float(v[inside].mean()), 1) for k, v in misses.items()}
    inside = float(((y >= low) & (y <= high)).mean())
    # One lucky day must not decide it, so most days have to improve too.
    better = average['model'] < (1 - MARGIN) * average[best] and np.mean(np.array(gains) > 0) > 0.6
    return {
        'average_miss': {k: round(v, 1) for k, v in average.items()},
        'typical_miss': {k: round(float(np.median(v)), 1) for k, v in misses.items()},
        # A partner's figure may be its own estimate, so grade the rest alone too.
        'average_miss_when_seen': {
            k: round(float(v[sure].mean()), 1) if sure.any() else None for k, v in misses.items()
        },
        'share_within_minutes': {
            m: {k: round(float((v <= m).mean()), 2) for k, v in misses.items()} for m in CLOSE
        },
        'best_simple': best,
        'days_better': round(float(np.mean(np.array(gains) > 0)), 2),
        'inside_range': round(inside, 2),
        'by_minutes_ahead': parts,
        'questions': len(y),
        'questions_seen': int(sure.sum()),
        'use_model': bool(better and 0.7 <= inside <= 0.92),
    }


def evaluate(trips, table=None, spans=FULL):
    table = table or timetable()
    history, hold, test, _ = spans
    trips, good = covered(trips)
    if good < sum(spans):
        raise ValueError(f'Needs {sum(spans)} days with enough trips, and has {good}')
    x, y, days, sure = examples(trips, table, history=history)
    split = days.max() - test
    # Leave a day between them, since a long trip can end on the next date.
    old, new = days < split, days > split
    model = fit(x[old], y[old], days[old], hold)
    low, middle, high = predict(model, x[new])
    guesses = simple(x[new]) | {'model': middle}
    ahead = x[new][:, FEATURES.index('ahead')]
    result = judge(y[new], days[new], guesses, low, high, ahead, sure[new])
    about = {'made_up': made_up(trips), 'trips': len(trips), 'good_days': good}
    return model, about | {'learnt_from': int(old.sum())} | result


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    trips, rejected = read(sys.argv[1])
    if sys.argv[2] == 'trial':
        _, report = evaluate(trips, spans=TRIAL)
        report.pop('use_model')
        print(json.dumps(report, indent=2))
        print('This is a trial on a short record. Nothing was saved')
        return
    model, report = evaluate(trips)
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    report['rows_left_out'] = len(rejected)
    text = json.dumps(report, indent=2)
    (out / 'report.json').write_text(text + '\n', encoding='utf-8')
    print(text)
    saved = out / 'delays.pickle'
    if report['made_up']:
        # Leave any real model alone.
        print('These trips are made up, so no model was saved')
    elif report['use_model']:
        saved.write_bytes(pickle.dumps(model))
        print('Saved', saved)
    else:
        saved.unlink(missing_ok=True)
        print('The model is not good enough. Use', report['best_simple'])


if __name__ == '__main__':
    main()
