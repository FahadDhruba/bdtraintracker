# Features that are off

These parts came from the original app but have no Bangladesh content yet. Their code is still here. Each has a switch in [features.ts](../src/core/features.ts).

Turn a switch on only after you add what it needs. The tests check that all switches are off, so update [content.test.mjs](../tests/content.test.mjs) too.

| Switch | What it shows | What it needs first |
| --- | --- | --- |
| `reports` | Delays, live positions and cancellations | A source of reports. See [live reports](live-reports.md) |
| `delayHistory` | Stations with more delays than usual | Several weeks of recorded arrivals, saved as `public/data/station-delays.bin` in the format of [delays.ts](../src/core/delays.ts) |
| `photos` | Train and station photos | Licensed photos in `public/photos`, with credits in `src/core/photographs.json` |
| `stories` | Short facts about trains and stations | Sourced facts in `src/core/stories.json` |
| `mystery` | A daily "guess the station" game | At least 28 station photos and descriptions in `src/core/mystery.json` |
| `equipment` | Coaches and engine details | A Bangladesh Railway source for coach layouts and engines |
| `rides` | 3D rides | See below |

## 3D rides

The renderer in [src/render](../src/render/) still draws the original electric trains, overhead wires and scenery. Before turning it on:

1. Make diesel locomotive and coach models. Put them in `public/models` and list them in [modelPacks.ts](../src/core/modelPacks.ts). The file names there are from the original app.
2. Remove the overhead wires, except in the depot of a line that has them.
3. Add scenic rides to [rides.ts](../src/core/rides.ts). The Padma Bridge and Jamuna Railway Bridge are good first choices.
4. Add landmarks to [places.ts](../src/core/places.ts) and rivers to `src/core/waters.json`.
5. Choose satellite pictures with a suitable licence. Then allow their address in [_headers](../public/_headers).
