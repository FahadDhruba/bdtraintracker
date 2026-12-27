import assert from 'node:assert/strict'
import test from 'node:test'
import { load } from './data.mjs'
import { numbered, point } from '../src/core/catalog.ts'
import { km, nearestOn, route } from '../src/core/geometry.ts'
import { applyArrivals, readArrivals } from '../src/core/arrivals.ts'
import { combineReports, readNetwork } from '../src/core/networkReports.ts'
import { readReport, supersedes } from '../src/core/reports.ts'
import { applyChanges, readChanges } from '../src/core/serviceChanges.ts'
import { active, run, runId } from '../src/core/motion.ts'
import { board } from '../src/core/explore.ts'
import { dayString, MIN, start, today } from '../src/core/time.ts'

// Made-up reports on real routes. No live source is connected yet.
load()
const day = today(Date.parse('2026-12-16'))
const at = (minute) => start(day) + minute * MIN
const iso = (ts) => new Date(ts).toISOString()

function observation(num, minute, delay, code, from, next, to, p = point(code)) {
  const time = at(minute)
  const t = numbered.get(num)
  const row = [num, 1, 0, p[1], p[0], 0, delay, 1, 1, code, from, next, to, 0]
  function read(values = {}, age = 0) {
    const stamp = time + MIN * age
    return readNetwork(
      {
        data: [Object.assign([...row], values)],
        meta: { timestamp: iso(stamp), observedAtMs: [time] },
      },
      stamp,
    ).fixes[runId(t, day)]
  }
  return { t, time, read }
}

test('two located stations recover a train even when the reported kilometres run backwards', () => {
  // Tangail and Ibrahimabad lie on the non-stop section from Airport to Natore.
  const t = numbered.get('791')
  const leg = route(t).legs[1]
  const booked = t.stops[1][2] + (nearestOn(leg, point('TNG')).at / leg.total) * 227
  const { time, read } = observation('791', Math.round(booked) + 20, 20, 'TNG', 110, 'IBR', 95)
  const fix = read()
  assert(fix?.network)
  assert.equal(fix.eventStamp, undefined)
  assert(km(run(t, day, time, fix).position, point('TNG')) < 0.7)
  for (const patch of [
    { 9: 'ZZZZ' },
    { 9: 'KHL' },
    { 11: 'DHA' },
    { 10: 5900 },
    { 8: 0 },
    { 3: 24.9, 4: 91.87 },
  ])
    assert.equal(read(patch), undefined, JSON.stringify(patch))
  assert.equal(read({}, 31), undefined)
})

const train = numbered.get('718')
const id = runId(train, day)
const last = train.stops.at(-1)[1]
const arrival = at(last - 3),
  checked = at(last - 1)
const total = route(train).total
const record = {
  train_no: train.num,
  start_date: dayString(day),
  status: 'arrived',
  cur_stn: 'DHA',
  km: total,
  source_updated_at: iso(arrival),
  ended_at: iso(checked - MIN),
  departs_at: iso(at(train.stops[0][2])),
}
const arrivals = (patch = {}, prior = {}) =>
  readArrivals({ count: 1, runs: [{ ...record, ...patch }] }, checked, prior)
const cancellation = () =>
  readChanges(
    {
      data: {
        summary: { updatedAt: iso(checked) },
        trains: [
          {
            startDate: record.start_date,
            trainNumber: train.num,
            primaryType: 'CANCELLED',
            status: 'cancelled',
            lastUpdatedAt: iso(checked),
          },
        ],
      },
    },
    checked,
  )

test('a dated completion retires a pin even while the timetable still shows it running', () => {
  const end = arrivals()
  const fix = end[id]
  assert.equal(run(train, day, checked).phase, 'running')
  const r = run(train, day, checked, fix)
  assert.equal(r.phase, 'arrived')
  assert(km(r.position, point('DHA')) < 0.1)
  assert.equal(fix.eventStamp, undefined)
  assert.equal(fix.calls.length, 0)
  assert(!active(checked, end).some((x) => x.id === id))
  assert(!board('DHA', checked, end).some((x) => x.id === id))
  assert.equal(readArrivals({ runs: [] }, checked + MIN, end)[id], fix)
  const moving = { [id]: { ...fix, completed: false, network: true, stamp: checked } }
  assert.equal(applyArrivals(moving, end)[id], fix)
  assert.equal(applyChanges(end, cancellation(), checked)[id].cancelled, true)
  const cancelled = applyChanges({}, cancellation(), checked)
  assert.equal(applyArrivals(cancelled, end)[id], cancelled[id])
  const observed = { ...moving[id], eventStamp: checked }
  assert.equal(applyArrivals({ [id]: observed }, end)[id], observed)
})

test('a missing, contradictory or future destination record cannot hide a train', () => {
  for (const changes of [
    { train_no: 718 },
    { start_date: '2026-12-15' },
    { start_date: '2026-12-32' },
    { status: 'scheduled' },
    { cur_stn: 'DAP' },
    { from: 'CXB' },
    { to: 'KHL' },
    { km: 90 },
    { km: NaN },
    { departs_at: iso(at(train.stops[0][2] - 10)) },
    { ended_at: undefined },
    { ended_at: iso(checked + MIN) },
    { source_updated_at: iso(at(train.stops[0][2] + 5)) },
    { source_updated_at: iso(checked + MIN) },
    { source_updated_at: '2026-12-16T18:27:00' },
  ])
    assert.deepEqual(arrivals(changes), {}, JSON.stringify(changes))
  for (const malformed of [null, { count: 2, runs: [record] }, { success: false, runs: [record] }])
    assert.throws(() => readArrivals(malformed, checked))
})

test('a kilometre conflict at the terminal needs the coordinates and the full route', () => {
  const [lng, lat] = point('DHA')
  const row = {
    km: total * 0.85,
    from: 'SYL',
    to: 'DHA',
    at_station: true,
    lat,
    lng,
    arrives_at: iso(at(last)),
  }
  assert(arrivals(row)[id]?.completed)
  for (const bad of [
    { from: undefined },
    { to: undefined },
    { lat: undefined },
    { lng: 'bad' },
    { lat: lat + 0.02 },
    { at_station: false },
    { at_station: 1 },
    { km: total * 0.7 },
    { km: -1 },
    { cur_stn: 'DAP' },
    { arrives_at: undefined },
    { arrives_at: iso(at(last + 60)) },
  ])
    assert.deepEqual(arrivals({ ...row, ...bad }), {}, JSON.stringify(bad))
})

test('a checked end status beats a newer map estimate without inventing actual times', () => {
  const status = {
    train_number: train.num,
    start_date: dayString(day),
    source_station: 'SYL',
    destination_station: 'DHA',
    running_status: 'end',
    lastUpdateIsoDate: iso(arrival),
    curStn: 'DHA',
  }
  const end = readReport(status, train, day, checked)
  assert(end.completed && !end.eventStamp)
  const estimate = { ...end, network: true, completed: undefined, stamp: checked }
  assert.equal(combineReports({ [id]: end }, { fixes: { [id]: estimate } })[id], end)
  assert(!supersedes(end, estimate))
  assert(supersedes(estimate, end))
  for (const patch of [
    { curStn: 'DAP' },
    { start_date: undefined },
    { status: 'running' },
    { cancelled: true },
    { source_station: 'CXB' },
  ])
    assert.throws(() => readReport({ ...status, ...patch }, train, day, checked))
})

test('an actual terminal arrival remains distinct from the status clock', () => {
  const raw = {
    train_number: train.num,
    start_date: dayString(day),
    source_station: 'SYL',
    destination_station: 'DHA',
    running_status: 'end',
    lastUpdateIsoDate: iso(arrival + MIN),
    curStn: 'DHA',
    days_schedule: train.stops.map(([station_code, a, d], index) => ({
      station_code,
      sch_arrival_tm: at(a) / 1000,
      sch_departure_tm: at(d) / 1000,
      ...(index === train.stops.length - 1
        ? { curStn: true, arrived: true, actual_arrival_tm: arrival / 1000 }
        : {}),
    })),
  }
  const now = checked + 10 * MIN
  const fix = readReport(raw, train, day, now)
  assert(fix.completed && fix.calls.at(-1).arrived)
  assert.equal(fix.eventStamp, arrival)
  assert.equal(fix.times.at(-2), last - 3)
  assert.equal(applyArrivals({ [id]: fix }, arrivals())[id], fix)
  assert.throws(() => readReport({ ...raw, partiallyCancelled: true }, train, day, now))
})
