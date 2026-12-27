import type { Point } from './catalog.ts'

// Real locations, primarily from OSM ways and nodes. The coordinates and
// orientation are geographic. Heights, details and visible range are models.
// The long axis of a model is measured anticlockwise from east in degrees.
export type Landmark = {
  id: string
  title: string
  point: Point
  heading: number
  width: number
  depth: number
  height: number
  range: number
  code?: string
}

// Footprint centres of station halls can be well away from the timetable
// point on the platforms. Keep the two separate.
export const halls: Landmark[] = []
export const landmarks: Landmark[] = []
export const sites = [...halls, ...landmarks]

// Example trains for a landmark. Resolve the actual position and side from
// each train's current geometry when the link opens.
export const exampleTrains: Record<string, string> = {}

// A window alongside a large monument sees a wall. Give the whole place
// context first. The window remains available on the indicated side.
const large = new Set<string>()
export const firstView = (id: string) => (large.has(id) ? 'aerial' : 'window')
export const viewingLead = (_id: string) => 0.054
