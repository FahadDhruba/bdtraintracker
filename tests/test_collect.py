"""Turning collected trips into records. The delays here are made up."""

from collections import Counter
from datetime import date
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import urllib.error
from urllib.robotparser import RobotFileParser

from scripts.collect import Client, Refused, finished, prompt, trip

PLACES = {'AAA': (90.0, 24.0), 'BBB': (90.2, 24.0), 'CCC': (90.4, 24.0)}
ROUTE = [['AAA', 1380, 1380], ['BBB', 1430, 1435], ['CCC', 1510, 1510]]


def stop(lon, late=None, **times):
    return {'station': {'longitude': lon, 'latitude': 24.0}, 'delay_minutes': late, **times}


class Collect(unittest.TestCase):
    def test_times_after_midnight_and_a_different_timetable(self):
        stops = [
            stop(90.0, 44, scheduled_departure='23:00'),
            stop(90.1, 50, scheduled_arrival='23:20'),
            stop(90.2, None, scheduled_arrival='23:50'),
            stop(90.4, 60, scheduled_arrival='01:15'),
        ]
        events = trip('1', date(2030, 1, 1), stops, ROUTE, PLACES).events
        self.assertEqual(list(events), [(1, 'depart'), (3, 'arrive')])
        # Booked at 01:15 there and 01:10 here, so it was 65 minutes late.
        last = events[3, 'arrive']
        self.assertEqual((last.booked, last.late), (1510, 65))

    def test_a_tap_gives_the_exact_time_and_when_we_learnt_it(self):
        tap = {'at': '2030-01-02T00:40:10.5+06:00', 'reports': 1, 'confirmed': False}
        utc = {'at': '2030-01-01T18:45:00+00:00', 'reports': 1, 'confirmed': False}
        stops = [
            stop(90.0, 12, scheduled_departure='23:00'),
            stop(90.2, 50, scheduled_arrival='23:50', reported_arrival=tap, reported_departure=utc),
        ]
        events = trip('1', date(2030, 1, 1), stops, ROUTE, PLACES).events
        arrive, depart = events[2, 'arrive'], events[2, 'depart']
        self.assertEqual((arrive.late, arrive.seen, arrive.source), (50, 1480, 'passenger'))
        self.assertEqual((depart.late, depart.source), (50, 'passenger'))
        self.assertEqual(events[1, 'depart'].source, 'partner')

    def test_only_one_of_several_taps_at_once_can_be_right(self):
        # Booked an hour apart. Stations 1 to 3 were tapped within a minute.
        together = {(j, 'arrive'): (60 * j, 200 + (j > 2)) for j in (1, 2, 3)}
        self.assertEqual(prompt(together), {(3, 'arrive'): 201})
        later = {(4, 'arrive'): (240, 262), (5, 'arrive'): (300, 320)}
        self.assertEqual(
            list(prompt(together | later)), [(3, 'arrive'), (4, 'arrive'), (5, 'arrive')]
        )
        # A tap on the last station by mistake must not remove the good ones.
        mistake = {(9, 'arrive'): (900, 263)}
        self.assertEqual(prompt(together | later | mistake), prompt(together | later))
        self.assertEqual(prompt({}), {})

    def test_a_delay_copied_from_the_stop_before_is_not_a_record(self):
        stops = [
            stop(90.0, 30, scheduled_departure='23:00'),
            stop(90.2, 30, scheduled_arrival='23:50'),
            stop(90.4, 41, scheduled_arrival='01:10'),
        ]
        counts = Counter()
        events = trip('1', date(2030, 1, 1), stops, ROUTE, PLACES, counts).events
        self.assertEqual(list(events), [(1, 'depart'), (3, 'arrive')])
        self.assertEqual(counts['copied from the stop before'], 1)

    def test_only_completed_trips_count(self):
        run = dict(run_id=5, status='completed', journey_date='2030-01-01')
        others = [
            run | dict(run_id=-6, data_source='predicted'),
            run | dict(run_id=7, status='running'),
        ]
        with (
            tempfile.TemporaryDirectory() as folder,
            mock.patch(
                'scripts.collect.load', return_value=[dict(number='1', runs=[run, *others])]
            ),
        ):
            self.assertEqual(finished(Path(folder)), {5: ('1', '2030-01-01')})

    def test_a_refusal_stops_at_once(self):
        client = object.__new__(Client)
        client.rules = RobotFileParser()
        client.rules.parse(['User-agent: *', 'Disallow: /api/v1/trains/private'])
        for code in (401, 403, 429):
            error = urllib.error.HTTPError('x', code, 'no', {}, None)
            client.load = mock.Mock(side_effect=error)
            with self.assertRaises(Refused):
                client.json('1/runs')
            self.assertEqual(client.load.call_count, 1)
        client.load = mock.Mock()
        with self.assertRaises(Refused):
            client.json('private')
        client.load.assert_not_called()


if __name__ == '__main__':
    unittest.main()
