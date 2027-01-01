# Predicting delays

The map has no live positions of its own. It should still be useful when nobody is sending reports, so it works in layers. Each layer works without the next one.

1. **Usual delay.** Every train already has one, from its past trips. This is on the map today.
2. **One known time.** If we learn that a train left 45 minutes late, add the usual change after that station to it.
3. **A model.** It learns what the first two get wrong, such as fog, busy days and a late incoming train.

## What the map does today

TrainKothay publishes one average delay for each train. The timetable build spreads it over the route, starting at half the average and ending a little above it. This shape is our guess. If a train averages under 5 minutes late, or has no figure, the map uses the timetable alone. No estimate is more than about two hours late.

Trains that usually run late show both times. Station boards, trip search and the time before departure always lead with the booked time, because the train may leave on time today.

Once there are trip records, this command writes `data/bd/usual.csv` with the usual delay at every stop. The next timetable build uses it in place of the guess. Look at the file before committing it, and make sure the owner of the records agrees to publish it.

```sh
python -m scripts.trips usual data/trips data/bd/usual.csv
```

## Trip records

Put CSV files in `data/trips/`. Git ignores that folder, because the records belong to the people who shared them. There is one row for each arrival or departure:

```csv
date,number,seq,station,event,booked,actual,seen,source
2026-12-27,759,4,TNG,arrive,2026-12-28T00:40,2026-12-28T02:04,2026-12-28T02:06,sms
```

| Column | Meaning |
| --- | --- |
| `date` | The date the train left its first station |
| `number` | Train number |
| `seq`, `station` | Place on the route, as in `data/bd/stops.csv` |
| `event` | `arrive` or `depart` |
| `booked`, `actual` | Bangladesh time with its own date, so a stop after midnight has the next date |
| `seen` | When we learnt the time. A test may not use it any earlier |
| `source` | `railway`, `sms`, `partner`, `passenger` or `made-up` |

The example row shows the format and is not a record. Check files with `python -m scripts.trips check data/trips`. It lists every row it leaves out and why.

Only collect records with permission from whoever holds them. For partner apps, that means a written yes to storing the records and to training on them. Do not get around a login, a human check or a `robots.txt` rule.

### Cleaning

Collected records are not all observations, so `scripts/collect.py` and `scripts/trips.py` remove:

- **Taps made later.** People often tap several past stations at once. Two stations an hour apart cannot both be right within a minute, so the later station is kept.
- **Filled-in delays.** A delay that exactly repeats the one before it, with no tap, is probably not an observation.
- **Impossible times.** A time that no train could have run is dropped. If half the times of a trip disagree, the whole trip goes.

A passenger's tap is saved with the source `passenger` and the moment we could have known it. Other figures keep the source `partner`, and the report grades the two separately.

## The model

```sh
python -m pip install -r scripts/requirements-ml.txt
python -m scripts.predict data/trips data/models
```

It needs at least 70 days with enough trips. Thin days before regular collection began do not count. It uses gradient-boosted trees from scikit-learn, which suit a small table and train in seconds without a special computer. It predicts an early, a likely and a late arrival.

The last 21 days are kept for the test, and the model never learns from them. It is compared with the timetable, the usual delay and one known time carried forward. It is saved only if all of these are true:

- its average miss is at least 3% smaller than the best simple estimate;
- it is better on more than 60% of the test days;
- its early-to-late range holds the real arrival 70% to 92% of the time.

Passing these tests only saves the model. Nothing on the site uses it until someone decides that it is accurate enough to show. Look at `share_within_minutes` and `average_miss_when_seen` in the report for that.

To see how it is going before there are 70 days, run a trial. It needs 20 days and saves nothing:

```sh
python -m scripts.predict data/trips trial
```

`data/models/report.json` has the results. Run it again each week. If the model stops being better, the script removes it.

## What is not known yet

The automatic tests use invented trips only:

```sh
python -m scripts.made_up_trips .cache/made-up/trips.csv 120 50
python -m scripts.predict .cache/made-up .cache/made-up/models
```

These trips follow rules we made up, so their results say nothing about real trains. They show that the model is accepted when there is something to learn and refused when there is not.

- Early trials on real trips are too short to settle whether the model beats one known time carried forward.
- Which train brings the train set for the next one is a guess from the timetable.
- Nothing runs the model for the website yet. That needs a small server, because the site is static.
