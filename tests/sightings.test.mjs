import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from './data.mjs'
import { numbered, trains } from '../src/core/catalog.ts'
import { stationEvents } from '../src/core/board.ts'
import { closestDay, distanceCovered, enabled, run, runId } from '../src/core/motion.ts'
import {
  addSighting,
  lateness,
  possible,
  sightingDay,
  sightingFixes,
  sightingsFor,
  undoSighting,
} from '../src/core/sightings.ts'
import { route } from '../src/core/geometry.ts'
import { MIN, start, today } from '../src/core/time.ts'

load()
const t = numbered.get('759')
const day = today(Date.parse('2026-12-27T12:00:00+06:00'))
const stop = (code) => t.stops.findIndex(([c]) => c === code)
const last = t.stops.length - 1
const see = (index, event, late, d = day) => ({
  num: t.num,
  day: d,
  index,
  event,
  at: start(d) + (t.stops[index][event === 'arrive' ? 1 : 2] + late) * MIN,
})
const fixFor = (list, now, d = day) => sightingFixes({}, list, now)[runId(t, d)]

test('one tap corrects the train and every later stop', () => {
  const s = see(2, 'depart', 130)
  const fix = fixFor([s], s.at)
  assert.equal(fix.delay, 130)
  assert(fix.own && fix.calls[2].departed)
  const r = run(t, day, s.at, fix)
  assert(Math.abs(distanceCovered(r) - route(t).starts[2]) < 0.1)
  assert(distanceCovered(run(t, day, s.at)) > distanceCovered(r) + 20)
  for (let i = 3; i <= last; i++) {
    // It can lose more time on the way, but may not win back two hours.
    const late = fix.times[2 * i] - t.stops[i][1]
    assert(late > 110 && late < 200, i + ' ' + late)
    assert(!fix.calls[i].arrived)
  }
})

test('a tap stays useful hours later, and is the same after reopening the app', () => {
  const s = see(2, 'depart', 130)
  const now = s.at + 90 * MIN
  const saved = JSON.parse(JSON.stringify([s]))
  assert.deepEqual(fixFor(saved, now).times, fixFor([s], s.at).times)
  assert.equal(fixFor(saved, s.at + 37 * 60 * MIN), undefined)
})

test('every stop of every train accepts both kinds of tap it can have', () => {
  for (const train of trains) {
    let d = day
    while (!enabled(train, d)) d--
    for (let index = 0; index < train.stops.length; index++)
      for (const event of ['arrive', 'depart']) {
        if (!possible(train, index, event)) continue
        for (const late of [0, 45, 400]) {
          const minute = train.stops[index][event === 'arrive' ? 1 : 2] + late
          const s = { num: train.num, day: d, index, event, at: start(d) + minute * MIN }
          const label = [train.num, index, event, late].join(' ')
          const fix = sightingFixes({}, [s], s.at)[runId(train, d)]
          assert(fix, label)
          assert.equal(fix.delay, late, label)
          for (let i = 1; i < fix.times.length; i++)
            assert(fix.times[i] >= fix.times[i - 1], label + ' goes back at ' + i)
        }
      }
  }
})

test('a very late train is found after the app has moved to the next run', () => {
  const s = see(stop('TGL') > 0 ? stop('TGL') : 3, 'arrive', 9 * 60)
  const shown = closestDay(t, s.at + 6 * 60 * MIN)
  assert(shown >= day)
  assert.equal(sightingDay(t, s.index, 'arrive', s.at, day + 1), day)
  const fixes = sightingFixes({}, [s], s.at)
  assert.equal(closestDay(t, s.at, fixes), day)
  // Long before it is due, and too late to be the earlier run.
  assert.equal(sightingDay(t, 0, 'depart', see(0, 'depart', -5 * 60).at, day), undefined)
  assert.equal(sightingDay(t, 0, 'arrive', s.at, day), undefined)
  assert.equal(sightingDay(t, last, 'depart', s.at, day), undefined)
})

test('the newest tap wins and can be undone', () => {
  const a = see(1, 'depart', 20),
    b = see(3, 'arrive', 35)
  let list = addSighting(addSighting([], t, a), t, b)
  assert.equal(list.length, 2)
  const fix = fixFor(list, b.at)
  assert(fix.calls[1].departed && fix.calls[3].arrived)
  assert.equal(fix.delay, lateness(t, b))
  assert.deepEqual(undoSighting(list, t.num, day), [a])
  // Seen at an earlier station later on, so the first report was wrong.
  const c = { ...see(2, 'arrive', 0), at: b.at + 5 * MIN }
  list = addSighting(list, t, c)
  assert.deepEqual(sightingsFor(list, t.num, day), [a, c])
  // No train covers the whole route in five minutes.
  const d = { ...see(last, 'arrive', 0), at: c.at + 5 * MIN }
  assert.deepEqual(addSighting(list, t, d), [d])
  assert.equal(undoSighting([a], t.num, day + 1).length, 1)
})

test('damaged saved data is ignored', () => {
  const good = see(2, 'depart', 10)
  const bad = [
    null,
    5,
    { ...good, num: 'x' },
    { ...good, index: 99 },
    { ...good, index: 1.5 },
    { ...good, event: 'fly' },
    { ...good, at: 'now' },
    { ...good, at: good.at + 60 * MIN },
  ]
  const fixes = sightingFixes({}, [...bad, good], good.at)
  assert.deepEqual(Object.keys(fixes), [runId(t, day)])
  for (const value of [undefined, null, 'x', {}]) assert.deepEqual(sightingFixes({}, value, 0), {})
})

test('station boards show the corrected time as an estimate', () => {
  const s = see(2, 'depart', 130)
  const index = 4
  const now = s.at + 2 * MIN
  const fixes = sightingFixes({}, [s], now)
  const row = stationEvents(t.stops[index][0], now, fixes, 'all').find(
    (v) => v.num === t.num && v.day === day,
  )
  assert(row.delay > 110 && !row.actual && row.usual === undefined)
  const passed = stationEvents(t.stops[2][0], now, fixes, 'depart').find((v) => v.num === t.num)
  assert(passed.actual)
  assert.equal(passed.delay, 130)
})
