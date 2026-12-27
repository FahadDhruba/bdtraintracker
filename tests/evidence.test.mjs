import assert from 'node:assert/strict'
import test from 'node:test'
import { load } from './data.mjs'
import { stationEvents } from '../src/core/board.ts'
import { numbered, point } from '../src/core/catalog.ts'
import { readReport, supersedes, RouteMismatch, readBoard } from '../src/core/reports.ts'
import { active, run, runId, recentEvent, fresh } from '../src/core/motion.ts'
import { passages, board, between } from '../src/core/explore.ts'
import { MIN, today, start } from '../src/core/time.ts'

load()
const day = today(Date.parse('2026-12-18'))
const at = (m) => start(day) + m * MIN
const iso = (m) => new Date(at(m)).toISOString()
const t = numbered.get('717')
const service = (minute, atStop = 0, eventMinute = minute - 2) => ({
  train_number: t.num,
  start_date: '2026-12-18',
  lastUpdateIsoDate: iso(minute),
  curStn: t.stops[atStop][0],
  days_schedule: t.stops.map(([station_code, a, b], i) => ({
    station_code,
    stops: true,
    sch_arrival_tm: at(a) / 1000,
    sch_departure_tm: at(b) / 1000,
    ...(i === atStop ? { actual_departure_tm: at(eventMinute) / 1000, departed: true } : {}),
  })),
})
const now = t.stops[2][2] + 9
const read = (o, m) => readReport(o, t, day, at(m))

test('source recency and the last confirmed event have separate clocks', () => {
  const f = read(service(now, 1, now - 36), now)
  assert.equal(f.stamp, at(now))
  assert.equal(f.eventStamp, at(now - 36))
  assert(fresh(f, at(now)))
  assert(!recentEvent(f, at(now)))
  assert(recentEvent(read(service(now, 1, now - 25), now), at(now)))
  const forecast = read({ ...service(now, 1, now - 8), eta: true }, now)
  assert(!recentEvent(forecast, at(now)))
  assert.equal(forecast.eventStamp, undefined)
})
test('newer envelopes cannot roll back the observed event or station', () => {
  const old = read(service(now - 2, 2, now - 7), now - 2)
  assert.equal(supersedes(old, read(service(now, 2, now - 8), now)), false)
  assert.equal(supersedes(old, read(service(now, 1, now - 2), now)), false)
  assert.equal(supersedes(old, read({ ...service(now, 2, now - 5), eta: true }, now)), false)
  assert(supersedes(old, read(service(now, 2, now - 5), now)))
  assert(!supersedes(old, { ...old, day: day + 1 }))
  assert(!supersedes(old, { ...old, number: '718' }))
})
test('unidentified movements and a next-day origin clock do not become a report', () => {
  assert.throws(() =>
    read({ ...service(now), start_date: undefined, train_number: undefined }, now),
  )
  const other = service(now)
  other.days_schedule[0].sch_departure_tm += 86400
  assert.throws(() => read(other, now), RouteMismatch)
})
test('full cancellation remains date-specific and partial cancellation never hides the whole train', () => {
  const c = numbered.get('701'),
    minute = 9 * 60 + 10,
    stamp = at(minute)
  const raw = {
    status: ' cancelled ',
    train_number: c.num,
    start_date: '18-12-2026',
    source_station: 'CTG',
    destination_station: 'DHA',
    lastUpdateIsoDate: iso(minute),
  }
  const f = readReport(raw, c, day, stamp)
  assert(f.cancelled)
  const key = runId(c, day),
    fixes = { [key]: f }
  const hit = (r) => r.id === key
  assert(active(stamp, {}).some(hit))
  assert(!active(stamp, fixes).some(hit))
  assert(board('DAP', stamp, {}).some(hit))
  assert(!board('DAP', stamp, fixes).some(hit))
  const listed = stationEvents('DAP', stamp, fixes, 'all').filter(
    (v) => v.num === c.num && v.day === day,
  )
  assert.equal(listed.length, 1)
  assert(listed[0].cancelled)
  assert(!listed[0].actual)
  assert.equal(listed[0].platform, undefined)
  assert(!passages(point('BRB'), 5, stamp, fixes).some(hit))
  assert(!between('CTG', 'DAP', stamp, fixes).some(hit))
  assert.equal(run(c, day, stamp, f).phase, 'cancelled')
  assert.equal(run(c, day, at(900), f).index, 0)
  assert(!run(c, day, at(900), f).speedKnown)
  assert(active(stamp + 1440 * MIN, fixes).some((r) => r.id === runId(c, day + 1)))
  assert.throws(
    () => readReport({ ...raw, status: 'partially_cancelled', cancelled: true }, c, day, stamp),
    RouteMismatch,
  )
  assert.throws(() => readReport({ ...raw, start_date: '17-12-2026' }, c, day, stamp))
  assert.throws(() => readReport({ ...raw, train_number: undefined }, c, day, stamp))
  assert.throws(() => readReport({ ...raw, lastUpdateIsoDate: iso(minute - 32) }, c, day, stamp))
})
test('a different train route cannot cancel a matching minute on this station board', () => {
  const [, a, b] = t.stops[2]
  const row = {
    number: t.num,
    from_stop: { stn_code: 'ASG' },
    from_code: 'DHA',
    to_code: 'SYL',
    live_data: {
      train_no: t.num,
      startDate: '18 Dec 2026',
      scheduled_arrival: iso(a),
      scheduled_departure: iso(b),
      last_update_isodate: iso(a),
      cancelled: true,
    },
  }
  assert(readBoard([row], 'ASG', at(a))[0].cancelled)
  assert.throws(() => readBoard([{ ...row, from_code: 'KHL' }], 'ASG', at(a)))
  assert.throws(() =>
    readBoard(
      [{ ...row, live_data: { ...row.live_data, destination_station: 'RAJ' } }],
      'ASG',
      at(a),
    ),
  )
})

test('a filled time is not an observation if the supplier explicitly marks it unreported', () => {
  for (const flag of [false, 0, '0', 'false', ' FALSE ']) {
    const raw = service(now, 2, now - 5)
    const row = raw.days_schedule[2]
    row.reported = flag
    row.arrived = true
    row.actual_arrival_tm = at(now - 6) / 1000
    const f = read(raw, now)
    assert.equal(f.calls[2].arrived, false)
    assert.equal(f.calls[2].departed, false)
    assert.equal(f.eventStamp, undefined)
    assert.equal(f.eta, true)
    assert.equal(f.delay, undefined)
    assert.equal(f.anchor, undefined)
  }
})
test('an arrival can be confirmed while a filled departure remains a forecast', () => {
  for (const flag of [false, 0, 'false', '0']) {
    const raw = service(now, 2, now - 5)
    Object.assign(raw.days_schedule[2], {
      actual_arrival_tm: at(now - 6) / 1000,
      reported: true,
      departed: flag,
    })
    const f = read(raw, now)
    assert.equal(f.calls[2].arrived, true)
    assert.equal(f.calls[2].departed, false)
    assert.equal(f.eventStamp, at(now - 6))
    assert.equal(f.delayEvent, 'arrival')
  }
  const raw = service(now, 2, now - 5)
  raw.days_schedule[2].arrival_reported = false
  raw.days_schedule[2].actual_arrival_tm = at(now - 6) / 1000
  assert.equal(read(raw, now).calls[2].arrived, false)
  assert.equal(read(raw, now).calls[2].departed, true)
  raw.days_schedule[2].departure_reported = false
  assert.equal(read(raw, now).eventStamp, undefined)
})
test('a board with an explicitly unreported arrival cannot confirm a train at a station', () => {
  const [code, a] = t.stops[2]
  const data = {
    train_no: t.num,
    startDate: '18 Dec 2026',
    scheduled_arrival: iso(a),
    last_update_isodate: iso(a + 2),
    arrived: true,
    actArr:
      new Date(at(a)).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Dhaka',
        hour: '2-digit',
        minute: '2-digit',
      }) + ', 18 Dec',
  }
  function row(extra) {
    return readBoard(
      [{ number: t.num, from_stop: { stn_code: code }, live_data: { ...data, ...extra } }],
      code,
      at(a + 2),
    )[0]
  }
  assert(row({}).arrived)
  assert.equal(row({ reported: false }).arrived, false)
  assert.equal(row({ arrival_reported: 0 }).arrived, false)
  assert(row({ departure_reported: 0 }).arrived)
})

test('a conflicting signal-box position can preserve a clock-matched earlier departure only', () => {
  const train = numbered.get('793')
  const index = train.stops.findIndex(([code]) => code === 'PBT')
  const stamp = train.stops[index][2] + 71 + 40
  const departure = train.stops[index][2] + 71
  const input = {
    start_date: '18-12-2026',
    lastUpdateIsoDate: iso(stamp),
    curStn: 'KDB',
    running_status: 'running',
    distance: 390,
    days_schedule: train.stops.map(([station_code, a, b], i) => ({
      station_code,
      stops: true,
      sch_arrival_tm: at(a) / 1000,
      sch_departure_tm: at(b) / 1000,
      ...(i === index && { actual_departure_tm: at(departure) / 1000, departed: true }),
      ...(i === index + 1 && { actual_arrival_tm: at(stamp + 3) / 1000, source: 'eta' }),
    })),
  }
  input.days_schedule.splice(index + 1, 0, {
    station_code: 'BMH',
    stops: false,
    curStn: true,
    actual_departure_tm: at(stamp - 15) / 1000,
  })
  const check = (report) => readReport(report, train, day, at(stamp))
  const f = check(input)
  assert.equal(f.station, 'PBT')
  assert.equal(f.eventStamp, at(departure))
  assert.equal(f.delay, 71)
  assert(!recentEvent(f, at(stamp)))
  assert.equal(f.anchor, undefined)
  assert.equal(f.calls[index + 1].arrival, undefined)
  assert.equal(f.passed.length, 0)
  assert.equal(check({ ...input, train_no: '793' }).eventStamp, at(departure))
  assert.throws(() => check({ ...input, train_number: '793', train_no: '794' }))
  assert.throws(
    () => check({ ...input, days_schedule: input.days_schedule.slice(1) }),
    RouteMismatch,
  )
  assert.throws(() => check({ ...input, curStn: train.stops[0][0] }), RouteMismatch)
  input.days_schedule[index].sch_departure_tm -= 600
  assert.throws(() => check(input), RouteMismatch)
})
