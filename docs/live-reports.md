# Connecting live reports

The app has no live source now. Every position comes from the timetable. This page says how to connect a source, such as a partner project, passenger reports or Bangladesh Railway.

## Steps

1. Get permission from the owner of the data.
2. Set the `provider` address in [reports.ts](../src/core/reports.ts).
3. Add that address to `connect-src` in [_headers](../public/_headers). The browser blocks it otherwise.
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
