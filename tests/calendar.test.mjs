import assert from 'node:assert/strict'
import test from 'node:test'
import { load } from './data.mjs'
import { makeTrain, numbered } from '../src/core/catalog.ts'
import { applyServiceCalendar } from '../src/core/serviceCalendar.ts'
import { applyServiceWindows } from '../src/core/serviceWindows.ts'
import { applyChanges, readChanges } from '../src/core/serviceChanges.ts'
import { active, enabled, run, runId } from '../src/core/motion.ts'
import { stationEvents } from '../src/core/board.ts'
import { dayString, DAY, MIN, start, today } from '../src/core/time.ts'

// The released lists of dated changes are empty. These made-up plans check that
// a holiday reduction or a renumbered train will work when one is added.
load()
const date = (text) => Date.parse(text) / DAY
const day = date('2026-12-16')
const at = (minute) => start(day) + minute * MIN
const t = numbered.get('717')
const id = runId(t, day)
const plan = {
  number: '717',
  from: 'DHA',
  to: 'SYL',
  first: date('2026-12-14'),
  last: date('2026-12-20'),
  days: [1, 3],
}

test('a planned reduction uses the origin day and expires on its last date', () => {
  const get = (text, plans = [plan]) =>
    applyServiceCalendar({}, undefined, start(date(text)), plans)[runId(t, date(text))]
  for (const off of ['2026-12-14', '2026-12-16']) {
    const fix = get(off)
    assert(fix?.cancelled && fix.plannedCancellation, off)
    assert.equal(fix.eventStamp, undefined)
  }
  for (const normal of ['2026-12-09', '2026-12-17', '2026-12-21', '2026-12-23'])
    assert.equal(get(normal), undefined, normal)
  assert.equal(get('2026-12-16', [{ ...plan, to: 'CTG' }]), undefined)
  const original = {}
  assert.equal(applyServiceCalendar(original, undefined, at(0)), original)
})

test('a planned cancellation keeps a board entry, while dated reports take precedence', () => {
  const now = at(780)
  const plans = [plan]
  const planned = applyServiceCalendar({}, undefined, now, plans)
  assert(active(now, {}).some((r) => r.id === id))
  assert(!active(now, planned).some((r) => r.id === id))
  assert.equal(run(t, day, now, planned[id]).phase, 'cancelled')
  const row = stationEvents('DHA', at(660), planned, 'depart').find((r) => r.num === t.num)
  assert.equal(row?.plannedCancellation, true)
  const feed = (status) =>
    readChanges(
      {
        data: {
          summary: { updatedAt: new Date(now).toISOString() },
          trains: [
            {
              trainNumber: t.num,
              startDate: dayString(day),
              sourceStationCode: 'DHA',
              destinationStationCode: 'SYL',
              lastUpdatedAt: new Date(now - MIN).toISOString(),
              status,
              primaryType: status.toUpperCase(),
            },
          ],
        },
      },
      now,
    )
  assert.equal(applyServiceCalendar({}, feed('reinstated'), now, plans)[id], undefined)
  const cancelled = feed('cancelled')
  const entry = applyServiceCalendar(applyChanges({}, cancelled, now), cancelled, now, plans)[id]
  assert(entry.cancelled && !entry.plannedCancellation)
  const estimate = {
    number: t.num,
    day,
    times: t.times,
    eta: true,
    calls: [],
    cancelled: false,
    stamp: now,
    checked: now,
    station: '',
  }
  assert(applyServiceCalendar({ [id]: estimate }, undefined, now, plans)[id].plannedCancellation)
  for (const extra of [
    { network: true },
    { eventStamp: now },
    { completed: true },
    { calls: [{ departed: true }] },
  ]) {
    const live = { ...estimate, ...extra }
    assert.equal(applyServiceCalendar({ [id]: live }, undefined, now, plans)[id], live)
  }
})

test('a temporary terminal keeps the section that still runs and yields to later evidence', () => {
  const i = t.stops.findIndex(([code]) => code === 'SRM')
  for (const side of ['first', 'last']) {
    const plans = [{ ...plan, boundary: { side, code: 'SRM' } }]
    const reverse = side === 'first'
    const now = at(reverse ? t.times[1] + 5 : t.times[2 * i] + 5)
    const fixes = applyServiceCalendar({}, undefined, now, plans)
    const fix = fixes[id]
    assert(fix.plannedRoute && !fix.cancelled && !fix.bulletin)
    assert.equal(fix[side], i)
    const cut = reverse ? 0 : t.stops.length - 1
    assert(fix.calls[cut].skipped && !fix.calls[i].skipped)
    assert(
      stationEvents(t.stops[cut][0], at(t.stops[cut][1] - 5), fixes, 'all').some(
        (e) => e.num === t.num && e.cancelled,
      ),
    )
    assert.equal(run(t, day, now, fix).phase, reverse ? 'waiting' : 'arrived')
    assert(!active(now, fixes).some((r) => r.id === id))
    const operating = at(reverse ? t.times[2 * i + 1] + 5 : t.times[1] + 5)
    assert(active(operating, fixes).some((r) => r.id === id))
    const observed = {
      ...fix,
      first: undefined,
      last: undefined,
      calls: [],
      plannedRoute: undefined,
      network: true,
      eventIndex: reverse ? 0 : i + 1,
      times: t.times,
    }
    assert.equal(applyServiceCalendar({ [id]: observed }, undefined, now, plans)[id], observed)
    const inside = { ...observed, eventIndex: reverse ? i + 1 : i - 1 }
    const limited = applyServiceCalendar({ [id]: inside }, undefined, now, plans)[id]
    assert(limited.network && limited.calls[cut].skipped && !limited.plannedRoute)
    assert.equal(inside.calls.length, 0)
  }
})

test('a renumbered train changes on one origin date and needs the same route', () => {
  const release = {
    snapshot: '2026-12-20',
    changes: [
      {
        old: '91',
        num: '95',
        name: 'Test Express',
        from: 'DHA',
        to: 'SYL',
        first: '2026-12-20',
        calls: 3,
        start: 600,
        end: 900,
      },
    ],
    specials: [{ num: '97', from: 'DHA', to: 'SYL', last: '2026-12-18' }],
  }
  const make = (num, from = 'DHA') =>
    makeTrain([
      num,
      'Test Express',
      'IC',
      127,
      [
        [from, 600, 600],
        ['BBR', 720, 725],
        ['SYL', 900, 900],
      ],
      [],
    ])
  const apply = (list, asof = release.snapshot) => {
    const table = new Map(list.map((x) => [x.num, x]))
    return applyServiceWindows(asof, table, makeTrain, release)
  }
  const old = make('91')
  assert.deepEqual(apply([old], '2026-12-21'), [])
  assert.deepEqual(apply([old, make('95')]), [])
  assert.deepEqual(apply([make('91', 'CTG')]), [])
  assert.equal(old.lastDay, undefined)
  const special = make('97')
  const [current] = apply([old, special])
  assert.equal(current.num, '95')
  assert.equal(current.previousNumber, '91')
  assert.equal(old.replacedBy, '95')
  const first = date('2026-12-20')
  assert(enabled(old, first - 1) && !enabled(current, first - 1))
  assert(enabled(current, first) && !enabled(old, first))
  assert(enabled(special, date('2026-12-18')) && !enabled(special, date('2026-12-19')))
  assert.equal(today(start(first)), first)
})
