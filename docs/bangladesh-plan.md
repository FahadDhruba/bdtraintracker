# Plan: a Bangladesh Railway version

Researched 27 December 2026. This plan adapts TrainRadar, which covers India, to Bangladesh Railway (BR).

**Status, 27 December 2026:** Phase 0 is done and most of Phase 1 is done. The app now shows 238 trains. TrainKothay and TrainKothai agreed to work together: TrainKothay's timetables and delay figures are in, and live positions wait for access. Sections 1 and 2 describe the project before that work. See [what is next](#7-build-phases).

**Recommendation:** first ship an honest timetable map in Bangla and English. Add passenger reports next, and pursue official GPS in parallel. No public BR live feed was found, so live data is the main risk.

## 1. What the project does now

- React, TypeScript, Vite and MapLibre, with a custom WebGL 3D ride. Everything is served as static files. There is no backend, database or account.
- Python scripts turn a timetable and OpenStreetMap (OSM) rails into compact files. The browser then calculates each train's position from the clock.
- The included data has 12,352 services and 8,411 stations, all for India.
- Indian live delays come from Loko, and Indian timetables and delay history come from 35 daily archive files. **Neither covers Bangladesh.**

## 2. What can be reused

| Part                                                                 | Decision             | Work needed                                                                                      |
| -------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| Map, search, boards, Nearby, Saved, sharing, Rail Passport           | Keep                 | Replace names, examples and text                                                                 |
| Position engine (`src/core/motion.ts`, `geometry.ts`)                | Keep                 | Set speeds for BR trains in `profiles.json`                                                      |
| Clock (`src/core/time.ts`)                                           | Change               | Indian time is UTC+5:30 and Bangladesh is UTC+6. Also change the time zone in the Python scripts |
| Track matching (`extract.py`, `tracks.py`, `stations.py`, `pack.py`) | Adapt                | Use the Bangladesh OSM extract, Bangla names and BR station codes                                |
| Timetable builder (`scripts/timetable.py`)                           | Replace              | It infers schedules from Indian run history. BR needs an importer for a reviewed CSV             |
| Train types and aliases (`src/core/catalog.ts`)                      | Replace              | Intercity, Mail/Express, Commuter, Local, Container and cross-border                             |
| Live reports (`networkReports.ts`, `reports.ts`, `boardReports.ts`)  | Replace the provider | Keep the matching and freshness rules. Remove Loko from the code and from `public/_headers`      |
| Station delays and past performance                                  | Hide at first        | Needs our own history. Bring it back after several weeks of reports                              |
| Stories, photos, Mystery Station                                     | Replace the content  | Bangladeshi stations, with a credit for every photo                                              |
| 3D rides                                                             | Last                 | BR main lines are diesel, so new locomotives are needed and overhead wires must go               |
| Name, logo, artwork, models                                          | Replace              | Not covered by the MIT licence, see section 6                                                    |

The interface text is written directly in English in the components. Bangla needs a small translation layer, Bangla digits and a Bangla font. Do this early.

## 3. Data sources

### Use these

| Need                   | Source                                                                                     | What was checked                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| East Zone timetable    | [BR East page](https://railway.gov.bd/pages/static-pages/691997bf933eb65569ddec51)         | Timetable 54, effective 10 March 2025. 8 scanned pages with no text layer, so it needs careful typing or OCR plus review             |
| West Zone timetable    | [BR West page](https://railway.gov.bd/pages/static-pages/691997b8933eb65569dde71d)         | Same timetable. 15 pages with a text layer. Numbers and times extract, but Bangla letters come out broken                            |
| Network map            | [BR network map, 2024](https://railway.gov.bd/pages/static-pages/691997b2933eb65569dde1f8) | Shows gauge, junctions, new lines and closed lines. Use it to check OSM                                                              |
| Tracks and stations    | [Geofabrik Bangladesh](https://download.geofabrik.de/asia/bangladesh.html)                 | `bangladesh-latest.osm.pbf`, 340 MB, updated daily, ODbL                                                                             |
| Changes and new trains | [Ministry of Railways](https://mor.gov.bd/) and BR notices                                 | Example: the [Dhaka–Pabna intercity](https://mor.gov.bd/pages/press-releases/6afefaae5d06f0834d9a739a) that started in November 2026 |
| Base map               | [OpenFreeMap](https://openfreemap.org/)                                                    | Already used by the app                                                                                                              |
| Borders                | OSM or [Natural Earth](https://www.naturalearthdata.com/)                                  | Replaces the Survey of India layer, which excludes commercial use                                                                    |
| Terrain and imagery    | Copernicus Sentinel-2                                                                      | Same process as the current build, for new areas                                                                                     |
| Photos                 | [Wikimedia Commons](https://commons.wikimedia.org/)                                        | Check the licence and credit for each photo                                                                                          |

**What the two PDFs contain**

- Intercity trains: number, name, weekly off-day, and arrival and departure at each listed stop.
- East Zone: 58 current intercity trains, 60 commuter and mail services, 8 container trains, and a list of closed trains.
- West Zone: about 170 numbered services across all types, from a rough extraction. It also has boards for Khulna, Rajshahi, Santahar, Parbatipur and Lalmonirhat.
- **Gap:** most mail, commuter and local trains have only start and end times. Their middle stops need the printed Working Time Table, station boards or volunteers. Until then, mark their positions as rough.

**The PDFs are not enough alone.** Timetable 54 is 21 months old. East Zone times [changed in August 2025](https://en.wikipedia.org/wiki/Probal_Express), trains have been added, and [others were suspended](https://www.thedailystar.net/news/bangladesh/news/locomotive-bet-falters-4299066) for lack of locomotives. Every service needs a "last verified" date and source.

### Use only for cross-checking

- [Wikipedia's train list](https://en.wikipedia.org/wiki/List_of_passenger_trains_in_Bangladesh): it cites the 2020 timetable.
- [Trains, stations and coaches JSON](https://www.github.com/nishatrhythm/Bangladesh-Railway-Trains-Stations-Coaches-Classes-Info): Bangla and English names, reported as MIT. No schedules are described. Not opened or verified here.
- [data.gov.bd routes](https://data.gov.bd/dataset/intercity-train-routes-bangladesh): a PDF last modified in 2017.

### Avoid

- **The e-ticket site and its private API.** Its [robots.txt](https://eticket.railway.gov.bd/robots.txt) disallows all automated access. Link to it for tickets.
- Taking data from other trackers without their agreement. Ask first, see [section 5](#5-partners).
- Unofficial "e-ticket railway" sites as a source of facts. Several look official but are not.

### Not running

BR's [cross-border page](https://railway.gov.bd/pages/static-pages/691997c4933eb65569ddefc1) says Maitree, Bandhan and Mitali have been suspended since 18 July 2024. Talks were [reported in September 2026](https://dailypioneer.com/news/india-bangladesh-discuss-resuming-passenger-train-services). No confirmed restart was found. Keep them in the data as suspended.

## 4. Live position: the hard part

BR has a tracking system called TTMS. Passengers reach it by texting `TR <train number>` to 16318, for [about Tk 4 per SMS](https://www.banglalink.net/en/apps-and-services/vas/train-tracking). No public API was found. Whether the SMS service works reliably today was not tested.

| Stage | Method                                                             | Label shown to users                |
| ----- | ------------------------------------------------------------------ | ----------------------------------- |
| A     | Timetable estimate                                                 | "Estimated from timetable"          |
| B     | One tap: "It just arrived", "It just left" or "Not here yet"       | "Reported by passengers, 4 min ago" |
| C     | "I'm on this train": GPS shared with consent while the app is open | "Live from passengers"              |
| D     | The user texts 16318 and pastes the reply                          | "From BR SMS, 10:42"                |
| E     | Official TTMS feed under a written agreement                       | "Bangladesh Railway"                |

Rules for B, C and D:

- Match GPS to the train's own route, direction and possible speed. Reject anything else.
- Prefer two independent reports before moving a train for everyone.
- Expire old reports and return to the timetable estimate.
- Never show an estimate as GPS.

A website cannot reliably collect GPS with the screen off. Stage C works in the browser only while the page is open. Background tracking needs an Android app.

**Stages B to D need a small backend:** an endpoint to submit reports, a short-lived store, abuse limits and a public JSON file of current positions. Cloudflare Workers with D1 or Durable Objects fits, because the project already targets Cloudflare.

**Official route:** write to the BR Director General and the Ministry of Railways. Ask for permission to reuse the timetable, the current Working Time Table and read-only TTMS data. A working demo makes this request stronger. A Right to Information request is a second option for the documents.

## 5. Partners

RailMate, TrainKothai, TrainKothay, Rail Live BD and BD Train Tracker are fellow projects helping the same passengers. Aim to share data with them. Their published terms were checked on 27 December 2026.

| Project                                                                                                                                                                          | What it says about its data                                                                                                                                                                | What to do                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| [TrainKothay](https://trainkothay.com/llms.txt)                                                                                                                                  | Publishes machine-readable [trains](https://trainkothay.com/data/trains.json) and [stations](https://trainkothay.com/data/stations.json), "open for grounding". No reuse licence is stated | Use privately to cross-check our data. Ask before republishing it |
| [TrainKothai](https://trainkothai.com/terms)                                                                                                                                     | No redistribution or commercial use without written permission. Links and short credited quotes are fine                                                                                   | Ask                                                               |
| [RailMate](https://railmatebd.com/en/terms)                                                                                                                                      | No scraping or automated access. Personal, non-commercial use only                                                                                                                         | Ask                                                               |
| [Rail Live BD](https://play.google.com/store/apps/details?id=com.gvwwebstudio.raillivebd), [BD Train Tracker](https://play.google.com/store/apps/details?id=com.traintracker.bd) | No data terms found on their store pages                                                                                                                                                   | Ask                                                               |

The TrainKothay files held 332 trains and 505 stations. Trains have Bangla names, off-days, start and end times, distance and average delay. Stations have codes and coordinates. The files give a stop count but no stop times, and their live file is an empty build-time snapshot, not a feed.

**Proposal: a shared open rail feed.** Too few reports is everyone's problem, and splitting passengers between apps makes it worse. Each project can publish the latest position of each train and read the others':

```text
train_number, origin_date, lat, lon, observed_at, method, reports, source
```

- `method` is `gps`, `passenger_report` or `sms`. Do not share timetable estimates as observations.
- Share train positions only, never a passenger's identity or raw GPS trail. Passengers must have agreed to this sharing.
- Show the source's name and link beside its data.
- Agree on a licence, a refresh rate and how to leave.

We can offer our reports, a corrected timetable, matched track geometry and our open-source map in return. Without partners the app still works using sections 3 and 4.

**What this project adds:** a national map with trains on the real tracks, Nearby for "which train just passed me?", clear labels for estimates and reports, Rail Passport, stories and 3D rides.

## 6. Legal and trust checklist

- [x] Keep the MIT licence and Sarthak Aggarwal's copyright notice for the code.
- [x] Replace the TrainRadar name, logo, artwork, photos and 3D models, or get permission. The two bundled fonts can stay, under their own licence. See [NOTICE.md](../NOTICE.md).
- [x] Remove `trainradar.co.in` from links, metadata, share cards and QR codes.
- [x] Remove the Survey of India layer.
- [x] Credit OSM. Share adapted OSM rail data under ODbL.
- [ ] Ask BR about reuse. No reuse licence was seen on the timetable pages.
- [x] State clearly: "Not affiliated with Bangladesh Railway."
- [ ] Before collecting GPS, get local legal advice on the [Personal Data Protection Ordinance 2025](https://www.thedailystar.net/tech-startup/news/bangladeshs-personal-data-protection-ordinance-2025-key-takeaways-4015401). Ask for clear consent, keep no user identity, delete raw points quickly and allow an opt-out.

## 7. Build phases

### Phase 0: clean base (done)

The working name is "BD Rail Map". Choose the public name before launch.

Choose the name. Remove Indian data, photos, stories, branding and Loko. Hide 3D, Mystery Station and delay history behind switches. Replace the border layer. Set UTC+6, and centre the map near 90.3°E, 23.7°N.

**Done when:** the app opens on Bangladesh, with no Indian content and passing tests.

### Phase 1: data (mostly done)

Done: all running intercity trains from timetable 54, matched to OSM track, with automatic checks.

Still to do:

- [ ] Compare 20 trains with the official times, by a second person.
- [ ] Confirm trains 809 and 810 (Burimari Express), whose times differ between sources.
- [ ] Confirm the off-days of 711, 712, 807 and 808.
- [ ] Find exact positions for the seven stations marked `approximate`.
- [ ] Add `changes.csv` when dated changes are needed, such as Eid trains.
- [ ] Record the gauge of each line and check trains against it.


Create `data/bd/stations.csv`, `trains.csv`, `stops.csv` and `changes.csv`. Enter all intercity trains first, with every row checked twice. Match stations to OSM. Write the importer and feed the existing track matcher.

Suggested columns:

```text
stations: code, name_en, name_bn, lat, lon, zone, gauge, status, source
trains:   number, name_en, name_bn, type, off_day, from, to, status, verified_on, source
stops:    number, seq, station_code, arrive, depart, day_offset, verified
changes:  number, from_date, to_date, kind, details, source
```

Automatic checks: times move forward, midnight is handled, speeds are possible, each off-day is a valid weekday, and each train follows connected track of its own gauge.

**Done when:** every running intercity train follows real tracks, and 20 sampled trains match the official times.

### Phase 2: public launch (MVP)

Map, train and station search in Bangla and English, station boards, Nearby, weekly off-days, Saved, sharing, an installable site, a link to official ticketing, and a "Report wrong time" button. Then add commuter, mail and local trains.

**Done when:** it works well on a low-end Android phone and slow mobile data, and every train shows its source and last check.

### Phase 3: passenger reports

Build the backend and stages B and D, then C. Begin with one busy corridor, Dhaka–Chattogram, because reports are only useful when many people use the same trains. Start saving delay history.

**Done when:** reported positions agree with observations on that corridor, and false reports are rejected.

### Phase 4: Android app and history

Wrap the web app with Capacitor. Add background GPS with consent, arrival alarms and an offline timetable. Bring back delay statistics using our own data.

### Phase 5: the special features

Rail Passport maps, Bangladeshi stories and Mystery Station. Then 3D rides: Padma Bridge, Jamuna Rail Bridge, Hardinge Bridge and the Cox's Bazar line. Dhaka Metro MRT Line 6 can be added as a frequency-based layer, because no public GTFS feed was found.

## 8. Main risks

| Risk                                    | Response                                                      |
| --------------------------------------- | ------------------------------------------------------------- |
| Timetable is out of date                | Dated changes file, user corrections, weekly check of notices |
| Trains run late but the map looks exact | Strong "estimated" label and no false precision               |
| Too few passengers report               | One corridor first, one-tap reports, station communities      |
| BR refuses or ignores the data request  | Stages A to D work without BR                                 |
| Scanned PDF errors                      | Double entry and automatic checks                             |
| OSM is missing new lines                | Compare with BR's 2024 map and fix OSM directly               |

BR's network is about [3,428 route-km](https://www.bssnews.net/js-session/375990), far smaller than India's. That makes a hand-checked timetable realistic, and it can be the project's main advantage.

## 9. Decisions and tasks for the owner

1. Public name and domain.
2. Free community project or commercial product. This affects permissions and data licences.
3. Text `TR 701` to 16318 from a Bangladeshi number, and record the reply, cost and delay.
4. Get the newest printed Working Time Table from a station or BR office.
5. Find two or three rail fans to check times.
6. Contact the partner projects, starting with TrainKothay.

## 10. Known limits of this research

- Track came from OpenStreetMap through Overpass. Every intercity section matched a line, but nobody has compared the lines with BR's own map.
- The intercity times were compared with one other public list, but not checked by a second person. The mail and commuter counts come from rough extraction.
- Partner features and terms come from their own pages. The apps were not tested.
