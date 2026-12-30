"""Turning collected trips into records. The delays here are made up."""

from datetime import date
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import urllib.error
from urllib.robotparser import RobotFileParser

from scripts.collect import Client, Refused, finished, trip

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
