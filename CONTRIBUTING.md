# Contributing

You do not need to write code to help. The most useful thing is a correct time.

## Report a wrong time or station

Open an issue with:

- the train number and station
- the time shown and the correct time
- your source, such as a station board, a printed timetable or a Bangladesh Railway notice
- the date of that source

For a train that runs after midnight, give the date it **left its first station**.

Do not post tickets, phone numbers, home locations or photos of passengers.

## Change the timetable

Edit the tables in `data/bd`, then follow the [data guide](scripts/README.md). Check every new row twice against its source.

Do not copy data from another app or website without its permission. Do not collect data from the e-ticket site, because its rules forbid automated access.

## Change the code

```sh
npm ci
npm run dev
```

The [architecture guide](docs/architecture.md) shows which file does what. Before you share a change:

```sh
npm run format
npm run check
npm run test:browser
npm run check:public
```

- `test:browser` uses installed Chrome. Set `CHROME_CHANNEL=chromium` to use Playwright's own browser, or `CHROME_PATH` to point to another one.
- Add a test for new behaviour.
- Never show an estimate as if it were a live position.
- Keep the app usable when a report or map tile fails to load.

For Python changes, use Python 3.12 or later:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements-dev.txt
.venv/bin/ruff check scripts tests
.venv/bin/ruff format --check scripts tests
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
```

Contributions of code are under the [MIT License](LICENSE). For data or pictures, give the source, licence and credit. Please follow the [community guidelines](CODE_OF_CONDUCT.md), and report security problems [privately](SECURITY.md).
