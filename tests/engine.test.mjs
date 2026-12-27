import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from './data.mjs'
import { makeTrain, numbered, point, trains } from '../src/core/catalog.ts'
import {
  active,
  closestDay,
  enabled,
  maxSpeed,
  passingMinute,
  progress,
  run,
  runId,
  traverse,
} from '../src/core/motion.ts'
import { km, leg, route } from '../src/core/geometry.ts'
import { DAY, dayString, fmt, MIN, start, today } from '../src/core/time.ts'
import { parseFormation, parseSchedule, readBoard } from '../src/core/reports.ts'
import { board, between, passages } from '../src/core/explore.ts'

load()
const at = Date.parse('2026-12-16T13:00:00+06:00')
const date = today(at)

test('the Bangladesh calendar rolls over at 18:00 UTC, including on overnight journeys', () => {
  assert.equal(dayString(today(Date.parse('2026-12-15T17:59:59Z'))), '2026-12-15')
  assert.equal(dayString(today(Date.parse('2026-12-15T18:00:00Z'))), '2026-12-16')
  assert.equal(new Date(start(date)).toISOString(), '2026-12-15T18:00:00.000Z')
  assert.equal(fmt(1441), '00:01')
  assert.equal(fmt(-1), '23:59')
  const t = numbered.get('793')
  assert(enabled(t, date))
  assert(active(start(date + 1) + 30 * MIN, {}).find((r) => r.id === runId(t, date)))
})

test('a weekly off-day belongs to the departure date of an overnight train', () => {
  // 759 Padma Express leaves Dhaka at 22:45 and does not start on Tuesdays.
  const t = numbered.get('759')
  const tuesday = today(Date.parse('2026-12-15T12:00:00+06:00'))
  const running = (text) =>
    active(Date.parse(text), {})
      .filter((r) => r.train === t)
      .map((r) => r.day)
  assert(!enabled(t, tuesday))
  assert.deepEqual(running('2026-12-15T02:00:00+06:00'), [tuesday - 1])
  assert.deepEqual(running('2026-12-15T23:30:00+06:00'), [])
  assert.deepEqual(running('2026-12-16T02:00:00+06:00'), [])
  assert.deepEqual(running('2026-12-16T23:30:00+06:00'), [tuesday + 1])
})

test('a stopped train stays still and simulated speed matches the distance covered', () => {
  const t = numbered.get('717'),
    trip = route(t),
    ts = start(date)
  const stop = run(t, date, ts + MIN * (t.times[2] + 0.1))
  assert.equal(stop.phase, 'stopped')
  assert.equal(stop.speed, 0)
  assert(km(stop.position, point('DAP')) < 0.001)
  for (let i = 0; i < t.stops.length - 1; i++) {
    const len = trip.legs[i].total
    const m = passingMinute(t, i, 0.52 * len, t.times)
    assert(Math.abs(traverse(t, i, m, len, t.times).d - 0.52 * len) < 0.004)
    const a = run(t, date, ts + MIN * m),
      b = run(t, date, ts + MIN * m + 1000)
    assert(Math.abs((b.km - a.km) * 3600 - a.speed) < 0.3)
    assert(a.speed <= maxSpeed(t))
  }
  assert.equal(progress(run(t, date, ts)), 0)
  assert.equal(progress(run(t, date, ts + DAY)), 1)
})

test('every section can be covered in its booked time without excessive speed', () => {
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

test('station boards, route search and nearby trains agree on direction and day', () => {
  for (const code of ['DHA', 'DAP', 'CTG', 'ISW', 'SNT'])
    assert(board(code, at, {}).length > 2, code)
  const trips = between('DHA', 'CTG', at, {})
  assert(trips.length >= 6)
  assert(trips.every((v) => v.index < v.last && v.arrive > v.until))
  assert(trips.every((v) => enabled(v.train ?? v.t, v.day)))
  const near = passages(point('DAP'), 6, at, {})
  assert(near.some((v) => v.at > at))
  assert.equal(new Set(near.map((v) => v.id)).size, near.length)
  assert.equal(closestDay(numbered.get('717'), at), date)
})

test('a schedule from another source wraps midnight and cannot change the installed one', () => {
  const t = parseSchedule(
    {
      train_number: '9999',
      schedule: [
        { station_code: 'DHA', departure: '23:15' },
        { station_code: 'BRB', arrival: '01:00' },
      ],
    },
    '9999',
    date,
  )
  assert.equal(t.stops[1][1], 1500)
  assert.equal(t.external, true)
  assert(!numbered.has(t.num))
  assert.throws(() => parseSchedule({}, '9999', date))
  const listed = parseSchedule(
    {
      train_number: '9999',
      running_days: '1111111',
      stations: [
        { code: 'DHA', dep_time: '22:00', arr_time: '', day: 1, is_stop: true },
        { code: 'DAP', arr_time: '22:23', dep_time: '22:28', day: 1, is_stop: true },
        { code: 'BRB', arr_time: '23:43', dep_time: '23:45', day: 1, is_stop: false },
        { code: 'CTG', arr_time: '04:30', dep_time: '', day: 2, is_stop: true },
      ],
    },
    '9999',
    date,
  )
  assert.equal(listed.stops.length, 3)
  assert.equal(listed.stops[2][1], 1440 + 270)
  assert.equal(listed.days, 127)
})

test('a schedule from another source cannot imply an impossible speed', () => {
  const t = parseSchedule(
    {
      train_name: 'Example Express',
      schedule: [
        { station_code: 'DHA', departure: '10:00' },
        { station_code: 'DAP', arrival: '10:02' },
      ],
    },
    '9999',
    date,
  )
  const l = route(t).legs[0]
  const speed = traverse(t, 0, (t.times[1] + t.times[2]) / 2, l.total, t.times)
  assert(speed.credible && speed.v <= 95.001)
  assert.equal(t.stops[1][1], 602)
})

test('a station platform and coach list belong to the selected station and train', () => {
  const listed = {
    number: '701',
    from_code: 'CTG',
    to_code: 'DHA',
    rake: 'EOG B1 B2 A1 H1',
    from_stop: { stn_code: 'CTG', platform: '1' },
    to_stop: { stn_code: 'DHA', platform: '5' },
  }
  const rows = { station: { code: 'DHA' }, trains: [listed] }
  assert.equal(readBoard(rows, 'DHA')[0].platform, '5')
  assert.throws(() => readBoard(rows, 'CTG'))
  assert.throws(() => readBoard({ trains: [listed] }, 'KHL'))
  assert.deepEqual(parseFormation(rows, numbered.get('701')), ['EOG', 'B1', 'B2', 'A1', 'H1'])
  assert.throws(() => parseFormation(rows, numbered.get('702')))
})

test('the four groups follow the category in the data', () => {
  for (const [group, cat] of ['IC', 'ML', 'CM', 'LC'].entries()) {
    const stops = [
      ['DHA', 600, 600],
      ['DAP', 630, 630],
    ]
    assert.equal(makeTrain(['1', 'Test', cat, 127, stops, []]).group, group)
  }
  assert.deepEqual([...leg('DAP', 'DHA').xy].reverse(), leg('DHA', 'DAP').xy)
})
