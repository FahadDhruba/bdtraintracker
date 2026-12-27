import type { Service, Train } from './catalog.ts'
import { DAY } from './time.ts'

// Dated corrections to one timetable release: a train renumbered, or a special
// that ended. A new timetable replaces them. There are none in this release.
type Change = {
  old: string
  num: string
  name: string
  from: string
  to: string
  first: string
  calls: number
  start: number
  end: number
}
type Special = { num: string; from: string; to: string; last: string }
export type ServiceWindows = { snapshot: string; changes: Change[]; specials: Special[] }
const release: ServiceWindows = { snapshot: '', changes: [], specials: [] }

// A deep link can load its small track extract before the full timetable.
export function snapshotNumber(num: string, asof: string) {
  if (asof !== release.snapshot) return num
  return release.changes.find((entry) => entry.num === num)?.old ?? num
}

export function applyServiceWindows(
  asof: string,
  numbered: Map<string, Train>,
  make: (service: Service) => Train,
  { snapshot, changes, specials } = release,
) {
  const additions: Train[] = []
  if (asof !== snapshot) return additions
  for (const entry of changes) {
    const { num, from, to } = entry
    const old = numbered.get(entry.old)
    if (
      !old ||
      numbered.has(num) ||
      old.days !== 127 ||
      old.stops.length !== entry.calls ||
      old.stops[0][0] !== from ||
      old.stops.at(-1)?.[0] !== to ||
      old.stops[0][2] !== entry.start ||
      old.stops.at(-1)?.[1] !== entry.end
    )
      continue
    // The new number keeps all booked calls. Borrow only the route and time
    // profile. Reports, performance history and equipment stay separate.
    const current = make([num, entry.name, old.cat, old.days, old.stops, []])
    current.times = old.times.slice()
    current.firstDay = Date.parse(entry.first) / DAY
    current.previousNumber = old.num
    old.lastDay = current.firstDay - 1
    old.replacedBy = num
    additions.push(current)
  }
  for (const { num, from, to, last } of specials) {
    const t = numbered.get(num)
    if (t && t.stops[0][0] === from && t.stops.at(-1)?.[0] === to)
      t.lastDay = Date.parse(last) / DAY
  }
  return additions
}
