# Data guide

You do not need this to run the app. The built files are already in `public/data`.

## The tables

Edit these files in `data/bd`:

| File | One row for each | Notes |
| --- | --- | --- |
| `trains.csv` | train | `off_day` is a three-letter day, two days with a space between, or empty. `timing` is `published` or `estimated`. Fill in `source` for every train. |
| `stops.csv` | stop | Times are 24-hour, as printed. Number `seq` from 1. |
| `stations.csv` | station | `code` is this project's own code. `position` names the OpenStreetMap object, `trainkothay`, or `approximate`. |
| `punctuality.csv` | train | Runs in 30 days, average minutes late and percent on time, from TrainKothay. |

Use the same time for arrival and departure at the first and last stops. Do not mark midnight. The importer adds a day when the clock goes back.

The importer stops with an error for an unknown station, a missing stop number, or a gap of over seven hours between two times. That gap usually means a typing mistake.

## Rebuild the trains

Use Python 3.12 or later. Run from the project root.

```sh
python3 -m venv .cache/tools
.cache/tools/bin/python -m pip install -r scripts/requirements.txt
bash scripts/fetch-osm.sh
.cache/tools/bin/python scripts/bangladesh.py "$PWD/.cache/bd/out" 2026-12-27
cp -r .cache/bd/out/* public/data/
node scripts/delivery.mjs public/data
npm test
```

Replace the date with today's date. `fetch-osm.sh` downloads from public OpenStreetMap servers. They are often busy, so it retries. You can skip it if `.cache/bd` is already filled.

If a new timetable takes effect, also change `EFFECTIVE` in [bangladesh.py](bangladesh.py).

## Update from TrainKothay

TrainKothay agreed to share its timetable and delay figures. One request gets everything, so do not ask for each train.

```sh
mkdir -p .cache/partners
curl -fsS -o .cache/partners/trainkothay.json https://trainkothay.com/api/v1/trains/profiles
.cache/tools/bin/python scripts/trainkothay.py .cache/partners/trainkothay.json 2026-12-27
```

Then rebuild the trains as above. The script replaces only rows whose source is TrainKothay. It never changes the official intercity rows. It leaves out trains that are suspended, planned or recorded fewer than three times in 30 days. Read the changes with `git diff data` before you keep them.

## Rebuild the borders

```sh
.cache/tools/bin/python scripts/borders.py
```

This writes `boundaries.bin`, `neighbours.bin` and `src/overview.json`. Division areas for search come from `bangladesh.py`.

## What each script does

| Script | Job |
| --- | --- |
| [fetch-osm.sh](fetch-osm.sh) | Downloads rails, stations, borders and coast |
| [bangladesh.py](bangladesh.py) | Reads the tables and runs the next two |
| [trainkothay.py](trainkothay.py) | Brings TrainKothay's data into the tables |
| [tracks.py](tracks.py) | Finds the railway line between each pair of stops |
| [pack.py](pack.py) | Writes the compact files |
| [borders.py](borders.py) | Draws the country, coast and neighbours |
| [delivery.mjs](delivery.mjs) | Splits the files for a fast first load |
| [links.mjs](links.mjs) | Makes small files for shared train links |
| [keep-assets.mjs](keep-assets.mjs) | Keeps files from the previous release for open tabs |
| [check-public.mjs](check-public.mjs) | Looks for private files before you publish |
