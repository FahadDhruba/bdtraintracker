"""Check the timetable importer with small made-up tables."""

from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'scripts'))

from bangladesh import clock, running, schedule  # noqa: E402

STATIONS = 'code,name_en,name_bn,role,lon,lat,position\nAAA,A,ক,,90,24,approximate\nBBB,B,খ,,90.1,24,approximate\n'
TRAINS = 'number,name_en,name_bn,type,off_day,timing,source,note\n1,Test,ক,{},{},published,Test,\n'
STOPS = 'number,seq,station,arrive,depart\n'


class Clocks(unittest.TestCase):
    def test_midnight_adds_a_day_once(self):
        calls = [('A', '22:50', '22:50'), ('B', '23:58', '00:03'), ('C', '04:30', '04:30')]
        self.assertEqual(running(calls), [['A', 1370, 1370], ['B', 1438, 1443], ['C', 1710, 1710]])

    def test_a_time_typed_out_of_order_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'B 09:21 is out of order'):
            running([('A', '10:00', '10:00'), ('B', '09:21', '09:24')])

    def test_invalid_clocks_are_rejected(self):
        for text in ('24:00', '9:30', '12:60', '12:5x', ''):
            with self.subTest(text=text), self.assertRaises(ValueError):
                clock(text)


class Tables(unittest.TestCase):
    def load(self, stops, kind='intercity', off=''):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            (path / 'stations.csv').write_text(STATIONS, encoding='utf-8')
            (path / 'trains.csv').write_text(TRAINS.format(kind, off), encoding='utf-8')
            (path / 'stops.csv').write_text(STOPS + stops, encoding='utf-8')
            return schedule(path)[1]

    def test_off_day_clears_one_bit(self):
        stops = '1,1,AAA,07:00,07:00\n1,2,BBB,08:00,08:00\n'
        self.assertEqual(self.load(stops)[0][3], 127)
        self.assertEqual(self.load(stops, off='Sun')[0][3], 126)
        self.assertEqual(self.load(stops, off='Fri')[0][3], 127 - 32)
        self.assertEqual(self.load(stops, kind='commuter')[0][2], 'CM')
        self.assertEqual(self.load(stops, off='Fri Sat')[0][3], 127 - 32 - 64)
        with self.assertRaises(ValueError):
            self.load(stops, off='Friday')

    def test_broken_rows_stop_the_build(self):
        first = '1,1,AAA,07:00,07:00\n'
        with self.assertRaisesRegex(ValueError, 'missing a stop'):
            self.load(first + '1,3,BBB,08:00,08:00\n')
        with self.assertRaisesRegex(ValueError, 'Unknown station'):
            self.load(first + '1,2,ZZZ,08:00,08:00\n')
        with self.assertRaisesRegex(ValueError, 'Stops without a train'):
            self.load(first + '1,2,BBB,08:00,08:00\n2,1,AAA,07:00,07:00\n')

    def test_the_shipped_tables_import(self):
        stations, trains = schedule()
        self.assertGreater(len(stations), 200)
        self.assertGreater(len(trains), 100)


if __name__ == '__main__':
    unittest.main()
