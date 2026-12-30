"""Invent trips, to test the prediction code before real records arrive.

Nothing here describes a real train's delays. The rules below are guesses.

    python -m scripts.made_up_trips data/trips/made-up.csv 130 60
"""

from datetime import date, timedelta
import sys

import numpy as np

from scripts.bangladesh import rows
from scripts.trips import MADE_UP, Event, Trip, partners, timetable, write


def invent(numbers, days, seed=1, first=date(2030, 1, 1), patterns=True):
    """With `patterns`, delays depend on fog, weekday and the incoming train.

    Without them a delay only drifts at random, so nothing beats carrying the
    last known delay forward. The test must then turn the model down.
    """
    rng = np.random.default_rng(seed)
    table = timetable()
    links = partners(table)
    base = {n: rng.gamma(2, 12) for n in numbers}
    extra = {n: rng.gamma(1.2, 2.5, len(table[n])) for n in numbers}
    ended, trips = {}, []
    for d in range(days):
        day = first + timedelta(days=d)
        fog = patterns and rng.random() < 0.25
        busy = patterns and day.weekday() in (3, 5)
        for n in sorted(numbers, key=lambda n: table[n][0][2]):
            if rng.random() < 0.1:
                continue
            stops = table[n]
            late = max(0, base[n] + rng.normal(0, 9))
            if patterns and n in links:
                other, ago = links[n]
                late += 0.7 * max(0, ended.get((other, d - ago), 0) - 45)
            trip = Trip(day, n)

            def note(seq, kind, booked, late, trip=trip):
                # Some reports never come, and the rest come a little late.
                late = round(late)
                if rng.random() < 0.8:
                    seen = booked + late + int(rng.integers(0, 8))
                    trip.events[seq, kind] = Event(booked, late, seen, MADE_UP)

            note(1, 'depart', stops[0][2], late)
            left = stops[0][2] + late
            for i in range(1, len(stops)):
                hour = stops[i][1] / 60 % 24
                late += extra[n][i] + rng.normal(0, 3)
                if fog and (hour < 9 or hour > 22):
                    late += rng.gamma(3, 3)
                if busy and 15 < hour < 21:
                    late += 5
                # It cannot arrive before it left the last stop.
                late = max(late, left - stops[i][1] + 1, 0)
                note(i + 1, 'arrive', stops[i][1], late)
                if i + 1 < len(stops):
                    note(i + 1, 'depart', stops[i][2], late)
                    left = stops[i][2] + late
            ended[n, d] = late
            trips.append(trip)
    return trips


def main():
    path, days, count = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    numbers = [r['number'] for r in rows('trains.csv') if r['type'] == 'intercity'][:count]
    write(path, invent(numbers, days))


if __name__ == '__main__':
    main()
