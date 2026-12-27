import test from 'node:test'
import assert from 'node:assert/strict'
import { compareDelays, recentDelays, delayPins, validArchive } from '../src/core/delays.ts'
import { start, today, weekday, MIN, DAY } from '../src/core/time.ts'

test('station comparisons use equivalent services, exclude cancellations and require coverage', () => {
  const s = compareDelays([16, 2, 13, 9, 10, 6, 4.5])
  assert.deepEqual([s.rate, s.usual, s.diff, s.level], [60, 45, 15, 'high'])
  assert.equal(compareDelays([20, 0, 20, 6, 14, 3, 5.1]).level, 'low')
  assert.equal(compareDelays([20, 0, 20, 6, 14, 3, 5.03]).level, 'low')
  assert.equal(compareDelays([15, 0, 10, 9, 10, 9, 0]).level, 'sparse')
  assert.equal(compareDelays([10, 1, 9, 9, 9, 9, 0]).level, 'sparse')
  assert.equal(compareDelays([15, 0, 11, 3, 11, 3, 4.46]).level, 'usual')
  assert.equal(compareDelays([0, 0, 0, 0, 0, 0, 0]).rate, undefined)
  assert.equal(compareDelays([20, 0, 8, 4, 4, 2, 1]).usual, undefined)
})

test('a checked board counts only fresh outcomes matched to this arrival and origin date', () => {
  const origin = today(Date.parse('2026-12-15'))
  const due = 1430,
    scheduled = start(origin) + due * MIN
  const now = scheduled + 42 * MIN
  const service = {
    num: '11111',
    stops: [
      ['A', 1200, 1200],
      ['B', due, due + 3],
    ],
    days: 1 << weekday(origin),
  }
  const report = {
    num: service.num,
    day: origin,
    arr: scheduled,
    eta: scheduled + 16 * MIN,
    arrived: true,
    checked: now,
  }
  const profiles = { 11111: [null, [4, 1]] }
  const score = (fields = {}, train = {}, at = now) =>
    recentDelays('B', at, [{ ...report, ...fields }], profiles, [{ ...service, ...train }])
  assert.deepEqual(score(), [1, 0, 1, 1, 1, 1, 0.25, [['11111', due, 16]]])
  assert.deepEqual(score({ eta: scheduled + 15 * MIN }), [1, 0, 1, 0, 1, 0, 0.25, []])
  assert.deepEqual(score({ cancelled: true }), [1, 1, 0, 0, 0, 0, 0, []])
  for (const invalid of [
    { num: '22222' },
    { day: origin - 1 },
    { arr: scheduled + 2 * MIN },
    { arrived: false },
    { eta: undefined },
    { eta: now + MIN },
    { checked: now - 16 * MIN },
    { checked: now + 3 * MIN },
    { eta: now, checked: now - 6 * MIN },
    { eta: now, checked: now - MIN },
  ])
    assert.deepEqual(score(invalid), [1, 0, 0, 0, 0, 0, 0, []])
  for (const excluded of [{ days: 0 }, { regional: ['wr'] }, { group: 2 }, { group: 3 }])
    assert.equal(score({}, excluded)[0], 0)
  assert.equal(score({}, {}, scheduled + 120 * MIN)[0], 0)
  assert.equal(score({}, {}, scheduled - 1)[0], 0)
  assert.equal(recentDelays('A', now, [report], profiles, [service])[0], 0)
  assert.deepEqual(recentDelays('B', now, [report, report], {}, [service]), [
    1,
    0,
    1,
    1,
    0,
    0,
    0,
    [],
  ])
  const overnight = { ...service, stops: [service.stops[0], ['B', due + 1440, due + 1440]] }
  const nextDay = {
    ...report,
    arr: scheduled + DAY,
    eta: scheduled + DAY + 25 * MIN,
    checked: now + DAY,
  }
  assert.equal(recentDelays('B', now + DAY, [nextDay], profiles, [overnight])[4], 1)
})

test('an archive is used only with its own timetable, dates and complete weeks', () => {
  const week = Array.from({ length: 7 }, () => [12, 0, 11, 6, 10, 6, 3, [['701', 715, 42]]])
  const archive = {
    timetable: '2026-12-27',
    fromDate: '2026-11-01',
    throughDate: '2026-12-01',
    sourceDate: '2026-12-10',
    dates: [2, 3, 4, 5, 6, 7, 8].map((d) => '2026-12-0' + d),
    stations: { DHA: week },
    profiles: {},
  }
  assert(validArchive(archive, '2026-12-27'))
  assert(!validArchive(archive, '2027-01-01'))
  for (const patch of [
    { dates: archive.dates.toReversed() },
    { dates: archive.dates.slice(1) },
    { fromDate: '2026-11-20' },
    { sourceDate: '2026-12-09' },
    { stations: {} },
    { stations: { DHA: week.slice(1) } },
    { stations: { DHA: Array(7).fill(null) } },
  ])
    assert(!validArchive({ ...archive, ...patch }, '2026-12-27'), JSON.stringify(patch))
  const pins = delayPins(archive, 0, [{ code: 'CTG' }, { code: 'DHA' }])
  assert.deepEqual(pins, [{ code: 'DHA', level: 'high', rate: 60, diff: 30 }])
})
