import { numbered, type Train } from './catalog.ts'
import { enabled, runId, type Fix, type Fixes } from './motion.ts'
import { limitRoute, type Bulletin } from './serviceChanges.ts'
import { MIN, start, today, weekday } from './time.ts'

// Date-limited reductions to the regular timetable, such as trains withdrawn
// for a holiday. Dates are departures from the origin in Bangladesh time.
type Boundary = { side: 'first' | 'last'; code: string }
export type Reduction = {
  number: string
  from: string
  to: string
  first: number
  last: number
  days: number[]
  boundary?: Boundary
}
const reductions: Reduction[] = []

function plannedSection(t: Train, fix: Fix, boundary: Boundary) {
  const i = t.stops.findIndex(([code]) => code === boundary.code)
  if (
    i <= 0 ||
    i >= t.stops.length - 1 ||
    t.stops.findLastIndex(([code]) => code === boundary.code) !== i
  )
    return
  const from = boundary.side === 'first'
  // An actual report beyond the planned boundary overrides this fallback.
  const outside = (j: number) => (from ? j < i : j > i)
  const observed = fix.eventIndex ?? fix.anchor?.index
  if (
    (observed !== undefined && outside(observed)) ||
    (!from && fix.anchor && fix.anchor.index >= i) ||
    fix.calls.some(
      (call, j) =>
        (outside(j) && (call?.arrived || call?.departed)) ||
        (j === i && (from ? call?.arrived : call?.departed)),
    )
  )
    return
  return limitRoute(t, fix, from ? i : undefined, from ? undefined : i)
}

// Apply this last, only on the live map. Never infer a cancellation from
// missing observations, reuse yesterday's notice or mask a reinstatement.
export function applyServiceCalendar(
  fixes: Fixes,
  feed: Bulletin | undefined,
  now: number,
  plans = reductions,
): Fixes {
  const base = today(now)
  let result = fixes
  for (const plan of plans) {
    if (plan.last < base - 2 || plan.first > base + 8) continue
    const t = numbered.get(plan.number)
    if (!t || t.external || t.stops[0][0] !== plan.from || t.stops.at(-1)![0] !== plan.to) continue
    // Include overnight runs and the same upcoming dates as the train picker.
    for (let day = Math.max(base - 2, plan.first); day <= Math.min(base + 8, plan.last); day++) {
      // A verified short working can vanish from the weekly mask because
      // the archive has no complete trip for that weekday. Keep the dated
      // operating portion. Full cancellations only suppress scheduled runs.
      if (!plan.days.includes(weekday(day)) || (!plan.boundary && !enabled(t, day))) continue
      const id = runId(t, day)
      const notice = feed && feed.issued <= now + MIN ? feed.entries.get(id) : undefined
      const fix = fixes[id]
      if (
        (notice && notice.until > now) ||
        fix?.cancelled ||
        fix?.completed ||
        fix?.changedRoute ||
        fix?.held ||
        fix?.bulletin ||
        fix?.first !== undefined ||
        fix?.last !== undefined ||
        fix?.revisedDeparture !== undefined
      )
        continue
      const schedule: Fix = {
        number: t.num,
        day,
        station: '',
        stamp: Math.min(start(plan.first), now),
        checked: now,
        cancelled: false,
        eta: false,
        times: t.times,
        calls: [],
      }
      if (plan.boundary) {
        const section = plannedSection(t, fix ?? { ...schedule, plannedRoute: true }, plan.boundary)
        if (!section) continue
        if (result === fixes) result = { ...fixes }
        result[id] = section
      } else {
        if (
          fix?.network ||
          fix?.eventStamp !== undefined ||
          fix?.calls.some((call) => call?.arrived || call?.departed)
        )
          continue
        if (result === fixes) result = { ...fixes }
        result[id] = { ...schedule, cancelled: true, plannedCancellation: true }
      }
    }
  }
  return result
}
