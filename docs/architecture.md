# How the app works

A React and TypeScript app, built by Vite. A static host serves the files. There is no server or database. The browser works out where each train is from the timetable, its usual delay and the clock.

## Follow a train through the code

1. [main.tsx](../src/main.tsx) starts [the loader](../src/core/startup.ts). A shared train link loads its own small file first, made by [links.mjs](../scripts/links.mjs).
2. [catalog.ts](../src/core/catalog.ts) lists trains and stations. [geometry.ts](../src/core/geometry.ts) rebuilds the railway line between stops.
3. [time.ts](../src/core/time.ts) handles Bangladesh time. [motion.ts](../src/core/motion.ts) finds the trains that are running and places them on the line.
4. [App.tsx](../src/App.tsx) joins the map and the panel. [controller.ts](../src/ui/controller.ts) handles selection and navigation.
5. [MapStage.tsx](../src/MapStage.tsx) runs MapLibre. [mapInk.ts](../src/mapInk.ts) draws the trains. [flatMap.ts](../src/flatMap.ts) is a simpler map for devices without WebGL.

## Where to change things

| Change | File |
| --- | --- |
| Name and links | [site.ts](../src/core/site.ts), `index.html`, `public/404.html` and `public/site.webmanifest` |
| Turn a feature on or off | [features.ts](../src/core/features.ts) |
| Train types | [catalog.ts](../src/core/catalog.ts) |
| Other spellings of a station | [catalog.ts](../src/core/catalog.ts) |
| Questions people can ask | [questions.ts](../src/core/questions.ts) |
| Train panel | [Details.tsx](../src/ui/Details.tsx) |
| Station panel | [StationPanel.tsx](../src/ui/StationPanel.tsx) |
| Nearby | [Nearby.tsx](../src/ui/Nearby.tsx) |
| Rail Passport | [passport.ts](../src/core/passport.ts) and [Passport.tsx](../src/ui/Passport.tsx) |
| Dated changes, such as Eid trains | [serviceCalendar.ts](../src/core/serviceCalendar.ts) |
| Colours | [palette.ts](../src/palette.ts) and [design.css](../src/design.css) |

## Rules for data

- Coordinates are longitude, then latitude. Distances are in kilometres.
- Stop times count minutes from midnight on the day a train **starts**, so they can pass 1,440. A weekly off-day also belongs to that starting day.
- A train number and its starting date together name one journey.
- Keep booked, expected and reported times separate. Never show an estimate as a live report.
- [snapshot.json](../public/data/snapshot.json) ties the timetable and track files together. Always replace them as a set. See the [data guide](../scripts/README.md).

## Privacy

Saved trains, settings and Rail Passport journeys stay in the browser. Nearby is worked out on the device. The map tile servers can see which area is being viewed. Analytics are off unless you set them up.

## Hosting

Run `npm run build` and serve `dist/` from the root of a domain. Keep the rules in [_headers](../public/_headers), or add the same rules to your host.

For Vercel, import the repository. [vercel.json](../vercel.json) sets the build and repeats the rules in `_headers`, which Vercel ignores. Change both files together; a test compares them.

For Cloudflare, copy [the example config](../wrangler.example.jsonc) to `wrangler.jsonc` and choose a name. `npm run publish:site` then publishes to the signed-in account.
