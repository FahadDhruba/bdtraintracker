import { numbered, type Point } from './catalog.ts'
import { indexAt, nearestOn, route } from './geometry.ts'
import { closestDay, passingMinute } from './motion.ts'
import { start, MIN } from './time.ts'

// Captured from the district on screen. Neighbouring prefetched windows
// never publish coverage until the train reaches them.
export type Scenery = {
  elevation: boolean
  streets: boolean
  buildings: number
  illustratedBuildings: number
  tracks: boolean
  platforms?: number
  illustratedPlatforms?: number
  footbridges?: number
  landmarks?: string[]
  satellite?: 2016 | 2025
}

// The points mark the central spans. Distances either side are in metres.
// Each scenic ride uses the same railway curve and service clock as the map.
export type SceneName = 'alpine' | 'ocean' | 'palm' | 'city' | 'valley'
export type Adventure = {
  slug: string
  num: string
  title: string
  place: string
  caption: string
  kind: SceneName
  point: Point
  from: number
  to: number
  pace: number
}
// Good first rides are the Padma Bridge link and the Jamuna Railway Bridge.
export const adventures: Adventure[] = []
export function rideAt(view: Adventure, now: number) {
  const train = numbered.get(view.num)
  if (!train) return
  const { legs, starts } = route(train)
  const best = legs
    .map((part, index) => ({ ...nearestOn(part, view.point), index }))
    .sort((a, b) => a.distance - b.distance)[0]
  if (!best || best.distance > 0.15) return
  const day = closestDay(train, now)
  const anchor = (starts[best.index] + best.at) * 1000
  const timeAt = (metres: number) => {
    const d = (anchor + metres) / 1000,
      i = indexAt(starts, d)
    return start(day) + MIN * passingMinute(train, i, d - starts[i], train.times)
  }
  return { train, day, anchor, ts: timeAt(view.from), end: timeAt(view.to), view }
}
export type Ride = NonNullable<ReturnType<typeof rideAt>>
