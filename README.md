# BD Rail Map

A map of Bangladesh Railway trains. See where each train should be now, follow its route and check station times.

"BD Rail Map" is a working name. This is an independent project and is **not affiliated with Bangladesh Railway**.

It is based on [TrainRadar](https://github.com/CodeSarthak/trainradar) by Sarthak Aggarwal, used under the [MIT License](LICENSE).

## What works now

- **Map:** 238 trains moving on real railway lines, with 410 stations: 124 intercity, and 114 mail, commuter and local.
- **Trains:** stops, times, route and weekly off-day. Most also show how late they usually run, and every train links to live tracking on a partner site.
- **Stations:** arrivals and departures, with English and Bangla names.
- **Search and questions:** try "Subarna", "চট্টগ্রাম" or "fastest train in Sylhet Division".
- **Nearby:** which train just passed me?
- **Saved trains, sharing and Rail Passport:** your saved trains and journeys stay in your browser.

## What to know before relying on it

- **Positions are estimates.** They use the timetable and each train's usual delay. There is no live data yet, so today's delays and cancellations do not show.
- The intercity timetable is Bangladesh Railway timetable 54, from 10 March 2025, plus a few announced changes. Some times will be out of date.
- Mail, commuter and local times come from TrainKothay. A train is left out if TrainKothay recorded it fewer than three times in 30 days, so some local services are missing.
- Eight stations have approximate positions. Station codes are this project's own.

Check with [Bangladesh Railway](https://railway.gov.bd/) before you travel.

## Partners

[TrainKothay](https://trainkothay.com/) shares timetables, delay figures and station positions. The app also links to live pages on TrainKothay and [TrainKothai](https://trainkothai.com/). Thank you to both.

## Run it

Use [Node.js 24](https://nodejs.org/) and npm.

```sh
npm ci
npm run dev
```

Open the address that Vite prints. You need no account, API key, database or Python.

## Check a change

| Command | What it checks |
| --- | --- |
| `npm test` | Timetable, routes, time, search and report rules |
| `npm run check` | Tests, types and a production build |
| `npm run test:browser` | The built site on phone and desktop sizes |
| `npm run check:public` | Private files, secrets and broken document links |

## More

| Document | Contents |
| --- | --- |
| [Plan](docs/bangladesh-plan.md) | Sources, partners and next steps |
| [Architecture](docs/architecture.md) | How the code fits together |
| [Features that are off](docs/features.md) | What live reports, 3D, photos and others need |
| [Live reports](docs/live-reports.md) | How to connect a source of train positions |
| [Data](scripts/README.md) | How to correct and rebuild the timetable |
| [Predictions](docs/predictions.md) | How usual delays and the delay model work |
| [Contributing](CONTRIBUTING.md) | How to help |

## Licence

The code is under the [MIT License](LICENSE). Railway lines and stations come from OpenStreetMap under ODbL. See [copyright and credits](NOTICE.md).
