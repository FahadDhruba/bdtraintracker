import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from './data.mjs'
import { numbered, trains } from '../src/core/catalog.ts'
import { stationEvents } from '../src/core/board.ts'
import { between } from '../src/core/explore.ts'
import { distanceCovered, maxSpeed, run, runId, traverse } from '../src/core/motion.ts'
import { route } from '../src/core/geometry.ts'
import { MIN, start, today } from '../src/core/time.ts'

load()
const day = today(Date.parse('2026-12-27T12:00:00+06:00'))
const at = (minute, d = day) => start(d) + minute * MIN
const padma = numbered.get('759')

test('a usual delay moves the estimate but never the booked times', () => {
  assert(trains.filter((t) => t.usuallyLate).length > 200)
  for (const t of trains) {
    for (const [i, [, arr, dep]] of t.stops.entries()) {
      assert(t.times[2 * i + 1] >= dep, t.num + ' leaves before its booked time')
      assert(t.times[2 * i] - arr <= 125, t.num)
      if (i) assert(t.times[2 * i] > t.times[2 * i - 1], t.num)
    }
  }
  assert.equal(padma.stops[0][2], 22 * 60 + 45)
  assert(padma.times[1] > padma.stops[0][2] + 20)
  assert(!numbered.get('231').usuallyLate)
})

test('the estimate is closer to a real report than the timetable was', () => {
  // A passenger saw 759 at Mohera, 80.4 km from Dhaka, at 01:42.
  const now = Date.parse('2026-12-28T01:42:00+06:00')
  const estimate = distanceCovered(run(padma, day, now))
  const booked = { times: Float64Array.from(padma.stops.flatMap(([, a, d]) => [a, d])), calls: [] }
  const timetable = distanceCovered(run(padma, day, now, booked))
  assert(Math.abs(estimate - 80.4) < 0.6 * Math.abs(timetable - 80.4))
  assert(estimate < route(padma).total)
})

test('station boards show the booked time first, before and after it', () => {
  const booked = at(padma.stops[0][2])
  for (const now of [booked - 170 * MIN, booked - 5 * MIN, booked + 10 * MIN]) {
    const row = stationEvents('DHA', now, {}, 'depart').find(
      (r) => r.id === padma.num + '@' + day + '-0',
    )
    assert(row, 'missing at ' + (now - booked) / MIN)
    assert.equal(row.at, booked)
    assert.equal(row.delay, undefined)
    assert(!row.actual)
    assert(row.usual >= 20 && row.usual <= 40)
  }
  // A real report replaces the average.
  const times = padma.times.map((t) => t)
  times[1] = padma.stops[0][2] + 3
  const fix = {
    number: '759',
    day,
    stamp: booked,
    checked: booked,
    eventStamp: booked,
    station: 'DHA',
    eta: false,
    cancelled: false,
    times,
    calls: [{ departure: times[1], departed: true }],
  }
  const row = stationEvents('DHA', booked + 4 * MIN, { [runId(padma, day)]: fix }, 'depart').find(
    (r) => r.num === '759',
  )
  assert.equal(row.usual, undefined)
  assert.equal(row.delay, 3)
})

test('trips between stations use booked times and never offer a departed train', () => {
  const booked = at(padma.stops[0][2])
  const trip = (now) => between('DHA', 'RAJ', now, {}).find((v) => v.t === padma)
  const next = trip(booked - 5 * MIN)
  assert.equal(next.until, booked)
  assert.equal(next.arrive, at(padma.stops.at(-1)[1]))
  assert(trip(booked + 5 * MIN).until > booked + 12 * 60 * MIN)
})

test('every section can be covered in its expected time without excessive speed', () => {
  for (const t of trains) {
    for (const [i, l] of route(t).legs.entries()) {
      const from = t.times[2 * i + 1],
        to = t.times[2 * i + 2],
        mid = (from + to) / 2
      const id = t.num + ' ' + t.stops[i][0] + '–' + t.stops[i + 1][0]
      const v = traverse(t, i, mid, l.total, t.times)
      assert(v.credible, id)
      assert(v.v >= 0 && v.v <= maxSpeed(t) + 0.0001, id)
      const arriving = traverse(t, i, to, l.total, t.times)
      assert.equal(arriving.v, 0)
      assert(Math.abs(arriving.d - l.total) < 0.0001)
      const before = traverse(t, i, mid - 0.0001, l.total, t.times)
      const after = traverse(t, i, mid + 0.0001, l.total, t.times)
      assert(Math.abs(v.v - ((after.d - before.d) * 60) / 0.0002) < 0.03, id)
    }
  }
})
