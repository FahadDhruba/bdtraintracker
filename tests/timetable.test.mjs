import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { file, load, read } from './data.mjs'
import { groups, numbered, point, stationList, stations, trains } from '../src/core/catalog.ts'
import { enabled } from '../src/core/motion.ts'
import { km, leg, route } from '../src/core/geometry.ts'
import { regionIndex, regionNames } from '../src/core/questions.ts'
import { livePages, usualDelay } from '../src/core/partners.ts'
import { DAY } from '../src/core/time.ts'

load()
const performance = async (num) =>
  JSON.parse(gunzipSync(file('history/' + num.slice(0, 2) + '.bin')))[num]
// These files have no quoted commas.
const table = (name) => {
  const [head, ...lines] = readFileSync(new URL('../data/bd/' + name, import.meta.url), 'utf8')
    .trim()
    .split(/\r?\n/)
  const keys = head.split(',')
  return lines.map((line) => {
    const cells = line.split(',')
    assert.equal(cells.length, keys.length, line)
    return Object.fromEntries(keys.map((key, i) => [key, cells[i]]))
  })
}
const sheet = {
  trains: table('trains.csv'),
  stops: table('stops.csv'),
  stations: table('stations.csv'),
}
const clock = (minute) =>
  String(Math.floor((minute % 1440) / 60)).padStart(2, '0') +
  ':' +
  String(minute % 60).padStart(2, '0')

test('the map holds exactly the trains, stops and days in the reviewed tables', () => {
  assert.equal(trains.length, sheet.trains.length)
  const calls = Map.groupBy(sheet.stops, (s) => s.number)
  assert.equal(calls.size, trains.length)
  const days = ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']
  for (const row of sheet.trains) {
    const t = numbered.get(row.number)
    assert(t, row.number)
    assert.deepEqual(
      t.stops.map(([code, a, d]) => [code, clock(a), clock(d)]),
      calls.get(row.number).map((s) => [s.station, s.arrive, s.depart]),
      row.number,
    )
    // 1 January 1970, day zero, was a Thursday.
    const off = days.filter((_, i) => !enabled(t, Date.parse('2026-12-17') / DAY + i))
    assert.deepEqual(off.sort(), row.off_day.split(' ').filter(Boolean).sort(), row.number)
    assert(row.source, row.number)
  }
})

test('every trip has ordered times and joined track between known stations', () => {
  for (const t of trains) {
    assert(t.stops.length >= 2, t.num)
    assert(t.stops[0][2] < 1440 && t.stops.at(-1)[1] < 2 * 1440, t.num)
    for (const [i, [code, a, d]] of t.stops.entries()) {
      assert(stations[code] && d >= a, t.num + ' ' + code)
      if (!i) continue
      const [prev, , left] = t.stops[i - 1]
      assert(a > left, t.num + ' ' + code)
      const l = leg(prev, code)
      const id = t.num + ' ' + prev + '–' + code
      assert(l.match, id)
      assert(l.xy.length >= 2 && l.ds.length === l.xy.length && l.mask.length === l.xy.length - 1)
      assert(km(point(prev), l.xy[0]) < 0.003 && km(point(code), l.xy.at(-1)) < 0.003, id)
      assert(l.ds.every((v, j) => !j || v >= l.ds[j - 1]))
      // A path far longer than the straight line has taken a wrong branch.
      assert(l.total < 12 + 3 * km(point(prev), point(code)), id + ' ' + l.total)
    }
  }
})

test('paired trains cover the same line in both directions', () => {
  for (const [a, b] of [
    ['701', '702'],
    ['717', '718'],
    ['793', '794'],
    ['813', '814'],
  ]) {
    const out = numbered.get(a),
      back = numbered.get(b)
    assert.equal(out.stops[0][0], back.stops.at(-1)[0])
    assert(Math.abs(route(out).total - route(back).total) < 3, a)
  }
  // Known line lengths: Dhaka to Chattogram is close to 320 km by rail.
  assert(Math.abs(route(numbered.get('701')).total - 320) < 8)
})

test('stations have both names, sit in the right division and inside Bangladesh', () => {
  const areas = read('regions')
  assert.deepEqual(Object.keys(areas).sort(), regionNames)
  const inside = Object.fromEntries(
    regionNames.map((name) => [name, regionIndex(areas[name]).contains]),
  )
  assert.equal(stationList.length, sheet.stations.length)
  for (const row of sheet.stations) {
    const s = stations[row.code]
    assert(s, row.code)
    assert.equal(s[2], row.name_en)
    assert.match(row.name_bn, /^[\u0980-\u09ff .()\u200c\u200d-]+$/, row.code)
    assert(inside[s[5]]?.(point(row.code)), row.code + ' ' + s[5])
    assert(/^(osm:[nwr]\d+|approximate|trainkothay)$/.test(row.position), row.code)
  }
  assert.equal(new Set(sheet.stations.map((s) => s.name_en)).size, sheet.stations.length)
})

test('each performance file holds only its own trains and claims no measurements', () => {
  const prefixes = new Set(trains.map((t) => t.num.slice(0, 2)))
  for (const prefix of prefixes) {
    const rows = JSON.parse(gunzipSync(file('history/' + prefix + '.bin')))
    for (const [num, row] of Object.entries(rows)) {
      assert(num.startsWith(prefix) && numbered.has(num))
      for (const leg of row.legs ?? []) assert(!leg?.[2], num)
    }
  }
})

test('delay figures and train groups match the shared tables', async () => {
  const shared = table('punctuality.csv')
  assert(shared.length > 200)
  for (const row of shared) {
    const { usual } = await performance(row.number)
    assert.deepEqual(usual, [+row.runs, +row.average_late, +row.on_time, row.asof], row.number)
    assert(usual[0] >= 5 && usual[2] >= 0 && usual[2] <= 100, row.number)
  }
  assert.deepEqual([...new Set(trains.map((t) => groups[t.group].name))].sort(), [
    'Commuter',
    'Intercity',
    'Local',
    'Mail & Express',
  ])
})

test('live links go to the right train, and long delays are not over-precise', () => {
  assert.deepEqual(
    livePages('701').map((p) => p.url),
    ['https://trainkothay.com/701/', 'https://trainkothai.com/track/701'],
  )
  assert.equal(livePages('231').length, 1)
  const say = (late) => usualDelay([20, late, 10, '2026-12-27'])
  assert.equal(say(2), 'Usually close to time')
  assert.equal(say(46), '46 min late on average')
  assert.equal(say(120), '2 h late on average')
  assert.equal(say(135), '2 h 15 min late on average')
  assert.equal(say(697), 'Over 4 hours late on average')
})
