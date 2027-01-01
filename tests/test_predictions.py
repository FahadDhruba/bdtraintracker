"""Trip records and the delay model, checked with made-up trips only."""

from datetime import date, timedelta
from pathlib import Path
import tempfile
import unittest

import numpy as np

from scripts.bangladesh import delays, expected, rows, schedule
from scripts.made_up_trips import invent
from scripts.predict import (
    FEATURES,
    TRIAL,
    Reports,
    covered,
    describe,
    evaluate,
    norms_by_week,
    simple,
)
from scripts.trips import (
    FIELDS,
    Event,
    Trip,
    clean,
    fill,
    partners,
    read,
    save_usual,
    timetable,
    usual,
    write,
)

HEADER = ','.join(FIELDS)
GOOD = '2026-12-27,759,4,TNG,arrive,2026-12-28T00:40,2026-12-28T02:04,2026-12-28T02:06,sms'
INTERCITY = [r['number'] for r in rows('trains.csv') if r['type'] == 'intercity']


class TripFiles(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'trips.csv'

    def load(self, *lines):
        self.path.write_text('\n'.join([HEADER, *lines]) + '\n', encoding='utf-8')
        return read(self.path)

    def test_a_stop_after_midnight_keeps_the_start_date(self):
        (trip,), rejected = self.load(GOOD)
        self.assertFalse(rejected)
        event = trip.events[4, 'arrive']
        self.assertEqual((trip.day, event.booked, event.late), (date(2026, 12, 27), 1480, 84))

    def test_bad_rows_are_left_out_with_a_reason(self):
        bad = {
            'Unknown train': GOOD.replace(',759,', ',7590,'),
            'Station is not at this place on the route': GOOD.replace('TNG', 'RAJ'),
            'Unknown source': GOOD.replace('sms', 'copied'),
            # The mistake of dating a stop after midnight one day early.
            'Delay is not believable. Check the date': GOOD.replace('28T02:04', '27T02:04'),
            'Seen before it happened': GOOD.replace('28T02:06', '28T01:00'),
            'No such event at the end of the route': GOOD.replace(',4,TNG', ',1,DHA'),
            'Use Bangladesh time without an offset': GOOD.replace('T00:40', 'T00:40+06:00'),
        }
        for reason, line in bad.items():
            trips, rejected = self.load(line)
            self.assertEqual(([r[2] for r in rejected], trips), ([reason], []))
        with self.assertRaises(ValueError):
            self.path.write_text('date,number\n', encoding='utf-8')
            read(self.path)

    def test_a_later_report_corrects_an_earlier_one(self):
        fixed = GOOD.replace('T02:04', 'T02:01').replace('T02:06', 'T02:30')
        for lines in ((GOOD, fixed), (fixed, GOOD)):
            (trip,), _ = self.load(*lines)
            self.assertEqual(trip.events[4, 'arrive'].late, 81)

    def test_made_up_trips_never_mix_with_real_ones_or_reach_the_map(self):
        trips = invent(['759'], 20)
        write(self.path, trips)
        again, rejected = read(self.path)
        self.assertEqual((again, rejected), (trips, []))
        with self.assertRaises(ValueError):
            save_usual(trips, self.path)
        with self.assertRaises(ValueError):
            self.load(GOOD, GOOD.replace('TNG,arrive', 'TNG,depart').replace('sms', 'made-up'))


class Cleaning(unittest.TestCase):
    def kept(self, *delays):
        events = {(i + 1, 'arrive'): Event(60 * i, v, 0, 'partner') for i, v in enumerate(delays)}
        return [e.late for e in clean(Trip(date(2030, 1, 1), '1', events)).events.values()]

    def test_a_lone_wrong_time_goes_and_the_rest_stays(self):
        self.assertEqual(self.kept(60, 65, 400, 70, 72), [60, 65, 70, 72])
        self.assertEqual(self.kept(51, 52, 541), [51, 52])
        self.assertEqual(self.kept(5, -50, 6, 8), [5, 6, 8])

    def test_a_long_hold_confirmed_later_stays(self):
        self.assertEqual(self.kept(10, 12, 190, 195, 192), [10, 12, 190, 195, 192])

    def test_two_times_that_disagree_are_both_dropped(self):
        self.assertEqual(self.kept(171, 38), [])
        self.assertEqual(self.kept(), [])


class UsualDelays(unittest.TestCase):
    def test_one_terrible_trip_does_not_move_the_usual_delay(self):
        trips = invent(['759'], 40)
        before = usual(trips)['759'][1, 'depart'][0]
        next(t for t in trips if (1, 'depart') in t.events).events[1, 'depart'].late = 900
        self.assertLess(abs(usual(trips)['759'][1, 'depart'][0] - before), 3)

    def test_a_missing_station_lies_between_its_neighbours(self):
        filled = fill({(1, 'depart'): (10, 9), (3, 'arrive'): (40, 9)}, 3)
        self.assertEqual(filled.tolist(), [[10, 10], [20, 30], [40, 40]])
        self.assertIsNone(fill({}, 3))

    def test_the_map_prefers_delays_measured_at_each_stop(self):
        trains = [t for t in schedule()[1] if t[0] in ('759', '231')]
        average = {'759': [26, 60, 0, '2026-12-27'], '231': [20, 2, 90, '2026-12-27']}
        guess = delays(trains, average, {})
        self.assertEqual(list(guess), ['759'])
        late = [row[0] for row in guess['759']]
        self.assertEqual((late[0], late[-1], late), (30, 69, sorted(late)))
        known = {'759': {(1, 'arrive'): (12, 30)}}
        row = delays(trains, average, known)['759'][1]
        self.assertEqual(row, [12, 30, None, 0, 0, None])
        self.assertIsNone(expected([['A', 5, 5], ['B', 5, 5]], [9, 60]))


class Predictions(unittest.TestCase):
    def test_nothing_learnt_later_changes_a_prediction(self):
        table = timetable()
        trips = invent(['759', '760', *INTERCITY[:12]], 40)
        links = partners(table)
        trip = next(t for t in reversed(trips) if t.number == '759' and len(t.events) > 12)
        now = sorted(e.seen for e in trip.events.values())[6]
        moment = trip.day.toordinal() * 1440 + now

        def row():
            norms = norms_by_week(trips, table)
            norm = norms[trip.day - timedelta(days=trip.day.weekday())]['759']
            reports = Reports(trips, norms)
            return describe(reports, table, links, norm, trip.day, '759', 12, now)

        before = row()
        self.assertFalse(np.isnan(before[FEATURES.index('last_late')]))
        changed = 0
        for t in trips:
            for e in t.events.values():
                if t.day.toordinal() * 1440 + e.seen > moment:
                    e.late += 500
                    changed += 1
        self.assertGreater(changed, 5)
        np.testing.assert_equal(row(), before)

    def test_one_known_time_is_carried_to_later_stops(self):
        x = np.full((3, len(FEATURES)), np.nan)
        # Usual delay here, usual growth, last known delay, minutes ahead.
        for column, values in zip(
            (0, 1, 2, 5), ([72] * 3, [40] * 3, [45, np.nan, 45], [90, 90, -99])
        ):
            x[:, column] = values
        self.assertEqual(simple(x)['carry'].tolist(), [85, 72, 99])

    def test_the_model_is_used_only_when_it_learns_something(self):
        for patterns in (True, False):
            _, report = evaluate(invent(INTERCITY[:24], 90, seed=4, patterns=patterns))
            self.assertTrue(report['made_up'])
            self.assertEqual(report['use_model'], patterns, report)

    def test_a_short_record_is_refused(self):
        with self.assertRaises(ValueError):
            evaluate(invent(['759', '760'], 45))

    def test_thin_old_days_do_not_count_as_history(self):
        trips = invent(INTERCITY[:24], 90)
        first = trips[0].day
        # For 60 days only one train was recorded, as in a partner's old trips.
        thin = [t for t in trips if t.day >= first + timedelta(days=60) or t.number == INTERCITY[0]]
        kept, good = covered(thin)
        self.assertEqual((kept[0].day, good), (first + timedelta(days=60), 30))
        with self.assertRaises(ValueError):
            evaluate(thin)
        _, report = evaluate(thin, spans=TRIAL)
        self.assertEqual(report['good_days'], 30)
        self.assertGreater(report['questions'], 100)
        self.assertEqual(covered([]), ([], 0))


if __name__ == '__main__':
    unittest.main()
