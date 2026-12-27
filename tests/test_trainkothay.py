"""Check how TrainKothay's stations and stops join the reviewed tables."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'scripts'))

from bangladesh import rows  # noqa: E402
from trainkothay import MIN_RUNS, SOURCE, Stations, calls_of, service_name  # noqa: E402


def stop(name, lng, lat, arrival=None, departure=None, code='QQQ', bangla='ক'):
    s = dict(code=code, name=name, name_bn=bangla, lng=lng, lat=lat)
    return s | {k: v for k, v in (('arrival', arrival), ('departure', departure)) if v}


def known():
    return [
        dict(
            code='FEN',
            name_en='Feni',
            name_bn='ফেনী',
            role='',
            lon='91.4',
            lat='23.0',
            position='osm:n1',
        )
    ]


class Matching(unittest.TestCase):
    def test_known_station_keeps_its_code_and_position(self):
        table = Stations(known(), [])
        self.assertEqual(table.code(stop('Feni Jn', 91.41, 23.01)), 'FEN')
        self.assertEqual(len(table.rows), 1)

    def test_close_station_with_another_name_stays_separate(self):
        table = Stations(known(), [])
        self.assertEqual(table.code(stop('Sharshadi', 91.4, 23.006, code='FEN')), 'SHA')
        self.assertEqual(table.rows[1]['position'], 'trainkothay')

    def test_openstreetmap_position_wins_when_the_name_agrees(self):
        osm = [('osm:n7', (91.5, 23.1), ['Kalidah']), ('osm:n8', (91.501, 23.1), ['Depot'])]
        table = Stations([], osm)
        table.code(stop('Kalidaha', 91.501, 23.1))
        self.assertEqual((table.rows[0]['position'], table.rows[0]['lon']), ('osm:n7', 91.5))

    def test_one_place_under_two_names_becomes_one_stop(self):
        train = dict(
            train_number='9',
            stops=[
                stop('Feni', 91.4, 23.0, departure='07:00'),
                stop('Lemua', 91.6, 23.2, '07:20', '07:22'),
                stop('Lemua Halt', 91.6, 23.2, '07:23', '07:25'),
                stop('Kasba', 91.9, 23.5, '08:00'),
            ],
        )
        calls = calls_of(train, Stations(known(), []))
        self.assertEqual([c[1:] for c in calls][1], ('07:20', '07:25'))
        self.assertEqual(len(calls), 3)

    def test_names_lose_direction_words(self):
        self.assertEqual(service_name('CU Shuttle Up 07:15'), 'CU Shuttle')
        self.assertEqual(service_name('Mymensingh Ml Dn'), 'Mymensingh Mail')


class Tables(unittest.TestCase):
    def test_official_intercity_rows_are_kept(self):
        trains = rows('trains.csv')
        shared = {t['number'] for t in trains if t['source'] == SOURCE}
        self.assertEqual(len(trains) - len(shared), 122)
        self.assertNotIn('701', shared)
        # Suspended cross-border trains and planned trains must stay out.
        self.assertFalse(shared & {'3107', '3129', '3131', '811', '817', '819'})
        runs = {r['number']: int(r['runs']) for r in rows('punctuality.csv')}
        self.assertTrue(all(runs.get(n, MIN_RUNS) >= MIN_RUNS for n in shared))


if __name__ == '__main__':
    unittest.main()
