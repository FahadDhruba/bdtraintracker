import { numbered, type Train } from './catalog.ts'
import { leg } from './geometry.ts'
import { enabled, minimumMinutes, runId, type Fixes } from './motion.ts'
import { readReport, supersedes } from './reports.ts'
import { dayString, MIN, sinceStart, start, today } from './time.ts'

// What one visitor saw, kept on their own device. Nobody else sees it, so a
// wrong tap can only change their own map.
export type Sighting = {
  num: string
  // The date the train left its first station.
  day: number
  index: number
  event: 'arrive' | 'depart'
  at: number
}

const KEEP = 36 * 60 * MIN
const MOST = 60
// A tap long before the booked time is about an earlier run or another train.
const EARLY = { arrive: 30, depart: 10 }
const LATE = 24 * 60
// Another date is a guess, so accept a smaller delay for it.
const LATE_OTHER = 16 * 60

export const possible = (t: Train, index: number, event: Sighting['event']) =>
  index >= 0 &&
  index < t.stops.length &&
  (event === 'arrive' ? index > 0 : index < t.stops.length - 1)

const bookedAt = (t: Train, s: Pick<Sighting, 'index' | 'event'>) =>
  t.stops[s.index][s.event === 'arrive' ? 1 : 2]
export const lateness = (t: Train, s: Sighting) =>
  Math.trunc(sinceStart(s.day, s.at) - bookedAt(t, s))

// A train that is many hours late is often still running when the app has
// moved on to the next departure. Find the run that this tap is about.
export function sightingDay(
  t: Train,
  index: number,
  event: Sighting['event'],
  at: number,
  preferred: number,
) {
  if (!possible(t, index, event)) return undefined
  const now = today(at)
  for (const day of new Set([preferred, now, now - 1, now - 2])) {
    const late = lateness(t, { num: t.num, day, index, event, at })
    if (enabled(t, day) && late >= -EARLY[event] && late <= (day === preferred ? LATE : LATE_OTHER))
      return day
  }
  return undefined
}

const order = (s: Sighting) => 2 * s.index + Number(s.event === 'depart')
const sameRun = (a: Sighting, b: Sighting) => a.num === b.num && a.day === b.day

function follows(t: Train, before: Sighting, after: Sighting) {
  if (order(before) >= order(after)) return false
  let minutes = 0
  for (let i = before.index; i < after.index; i++)
    minutes += minimumMinutes(t, leg(t.stops[i][0], t.stops[i + 1][0]).total)
  // A tap can come a minute early or late at both stations.
  return (after.at - before.at) / MIN + 2 >= minutes
}

// The newest tap wins. Drop older ones that it proves wrong.
export function addSighting(list: Sighting[], t: Train, next: Sighting) {
  return [
    ...list.filter((s) => s.at > next.at - KEEP && (!sameRun(s, next) || follows(t, s, next))),
    next,
  ].slice(-MOST)
}
export const sightingsFor = (list: Sighting[], num: string, day: number) =>
  list.filter((s) => s.num === num && s.day === day).sort((a, b) => a.at - b.at)
export function undoSighting(list: Sighting[], num: string, day: number) {
  const last = sightingsFor(list, num, day).at(-1)
  return list.filter((s) => s !== last)
}

// Saved data can come from an older version or be edited by hand.
function usable(s: Sighting, now: number) {
  const t = s && numbered.get(s.num)
  return (
    !!t &&
    Number.isInteger(s.day) &&
    Number.isInteger(s.index) &&
    (s.event === 'arrive' || s.event === 'depart') &&
    possible(t, s.index, s.event) &&
    Number.isFinite(s.at) &&
    s.at <= now + 2 * MIN &&
    s.at > now - KEEP &&
    lateness(t, s) >= -EARLY[s.event] &&
    lateness(t, s) <= LATE
  )
}

// Use the same rules as any other report: keep the observed times, then carry
// the delay forward with this train's usual running times.
export function sightingFixes(previous: Fixes, list: unknown, now: number): Fixes {
  if (!Array.isArray(list)) return previous
  const runs = new Map<string, Sighting[]>()
  for (const s of list as Sighting[]) {
    if (!usable(s, now)) continue
    const id = runId(numbered.get(s.num)!, s.day)
    runs.set(id, [...(runs.get(id) ?? []), s])
  }
  const result = { ...previous }
  for (const [id, seen] of runs) {
    const last = seen.reduce((a, b) => (order(b) > order(a) ? b : a))
    const { day, at } = last
    const t = numbered.get(last.num)!
    const find = (index: number, event: Sighting['event']) => {
      const s = seen.find((v) => v.index === index && v.event === event)
      return s && s.at / 1000
    }
    const calls = t.stops.map(([station_code, arr, dep], i) => {
      const arrival = find(i, 'arrive'),
        departure = find(i, 'depart')
      return {
        station_code,
        stops: true,
        sch_arrival_tm: (start(day) + arr * MIN) / 1000,
        sch_departure_tm: (start(day) + dep * MIN) / 1000,
        actual_arrival_tm: arrival,
        actual_departure_tm: departure,
        arrived: arrival !== undefined,
        departed: departure !== undefined,
        ...(i === last.index && { curStn: true }),
      }
    })
    try {
      const fix = readReport(
        {
          train_number: t.num,
          start_date: dayString(day),
          curStn: t.stops[last.index][0],
          lastUpdateIsoDate: new Date(at).toISOString(),
          days_schedule: calls,
        },
        t,
        day,
        at,
      )
      fix.own = true
      if (supersedes(result[id], fix)) result[id] = fix
    } catch {
      // One bad entry must not hide the others.
    }
  }
  return result
}
