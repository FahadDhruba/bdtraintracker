# Connecting live reports

The app has no live source now. Positions come from the timetable and each train's usual delay, corrected by what the visitor reports on their own device. This page says how to connect a source, such as a partner project, passenger reports or Bangladesh Railway.

## What a visitor reports

On a train's page, a visitor can tap "It just arrived" or "It just left" for any stop. The code is in [sightings.ts](../src/core/sightings.ts) and [SeenTrain.tsx](../src/ui/SeenTrain.tsx).

- The tap passes through the same reader as any other report, so the delay is carried along the rest of the route with the train's usual running times.
- It is saved in the browser for 36 hours. Nothing is sent, so a wrong tap affects one person, who can undo it.
- If the app has moved on to the next departure, the tap is matched to an earlier run that is up to 16 hours late.
- The newest tap wins. Older ones that it makes impossible are dropped.

Sharing these reports between visitors needs a small server, limits against false reports, and the visitor's agreement. None of that exists yet.

## Partners

Checked on 27 December 2026.

| Partner | What works now | What live positions need |
| --- | --- | --- |
| TrainKothay | Timetables, delays and stations are in the app | Its live list answers "Please confirm you are human". Ask for an access key or a partner address |
| TrainKothai | Links to its live pages | Its `/api/` is closed to other programs, its train pages have a bot check, and its terms ask for written permission. Ask for an address and that permission |

Do not work around these checks. Ask each partner for:

1. an address that returns all current positions in one request, and a key if needed
2. for each train: number, starting date, latitude, longitude, delay and time of the position
3. how often we may ask
4. how they want to be credited
5. permission in writing to show the data on a public site

A key must stay on a small server, because visitors can read everything in the app.

## Steps

1. Get permission from the owner of the data.
2. Set the `provider` address in [reports.ts](../src/core/reports.ts).
3. Add that address to `connect-src` in [_headers](../public/_headers) and [vercel.json](../vercel.json). The browser blocks it otherwise.
4. Turn on `reports` in [features.ts](../src/core/features.ts).
5. Name the source in [About](../src/ui/About.tsx) and in [NOTICE.md](../NOTICE.md).

A new source probably will not use the format below. Convert it on a small server, or change the readers.

## What the app asks for

| Address after `provider` | Used for | Reader |
| --- | --- | --- |
| `live/map` | All train positions | [networkReports.ts](../src/core/networkReports.ts) |
| `live/trains?status=arrived` | Trains that have finished | [arrivals.ts](../src/core/arrivals.ts) |
| `live/exceptions?limit=1000` | Cancelled and changed trains | [serviceChanges.ts](../src/core/serviceChanges.ts) |
| `train/live/status` | One train, stop by stop | [reports.ts](../src/core/reports.ts) |
| `station/live` | One station board | [boardReports.ts](../src/core/boardReports.ts) |
| `train/schedule` | A train missing from the timetable | [reports.ts](../src/core/reports.ts) |

The tests show working examples of each: [network](../tests/network.test.mjs), [arrivals](../tests/arrivals.test.mjs), [changes](../tests/changes.test.mjs) and [reports](../tests/reports.test.mjs).

## Rules to keep

The app rejects a report unless:

- it names the train number and the date the train left its first station
- its time is recent, normally within 30 minutes
- its position is on that train's own line, in the right direction
- the train could have got there at a possible speed

A missing report never means a cancelled train. An estimate never gets a check mark. When reports stop, the map goes back to the timetable.

These limits match what the code does today. Test them again with real Bangladeshi reports.
