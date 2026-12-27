import test from 'node:test'
import assert from 'node:assert/strict'
import { load, read } from './data.mjs'
import {
  numbered,
  point,
  stationList,
  stationPriority,
  stationRole,
  stations,
} from '../src/core/catalog.ts'
import { active } from '../src/core/motion.ts'
import { busiestStations, search, stationActivity, stationMatches } from '../src/core/explore.ts'
import { answer, numberQuery, parseQuestion, regionIndex } from '../src/core/questions.ts'
import { today, weekday } from '../src/core/time.ts'

load()
const at = Date.parse('2026-12-16T13:00:00+06:00')
const polygons = read('regions')

test('stations are found by English, Bangla, code and older spellings', () => {
  for (const [term, code] of [
    ['dhaka', 'DHA'],
    ['ঢাকা', 'DHA'],
    ['kamalapur', 'DHA'],
    ['chittagong', 'CTG'],
    ['চট্টগ্রাম', 'CTG'],
    ['comilla', 'CUM'],
    ['jessore', 'JSR'],
    ['bogra', 'BGR'],
    ['CXB', 'CXB'],
  ])
    assert.equal(stationMatches(term)[0], code, term)
  assert(stationMatches('gazipur').includes('JDP'))
  assert.equal(stationRole('ISW') !== '', true)
  assert.equal(stationList.length, stationPriority.length)
  assert(stationPriority.slice(0, 12).some((s) => s.code === 'DHA'))
  assert(stationPriority.every((v, i) => i === 0 || v.weight <= stationPriority[i - 1].weight))
})

test('trains are found by number and name', () => {
  const found = (term) => search(term, new Set()).map((t) => t.num)
  assert.equal(found('701')[0], '701')
  assert(found('subarna').includes('701') && found('subarna').includes('702'))
  assert(found('padma').includes('759'))
})

test('station rankings use the date of the stop and keep local trains apart', () => {
  const day = today(at)
  const service = {
    days: 1 << weekday(day - 1),
    cat: 'IC',
    group: 0,
    motionClass: 'IC',
    stops: [
      ['A', 1438, 1438],
      ['B', 1445, 1446],
      ['C', 1462, 1462],
    ],
  }
  const services = [service, { ...service, group: 2, cat: 'CM' }, { ...service, group: 3 }]
  const result = stationActivity(day, services)
  assert.deepEqual(
    result.map((s) => s.code),
    ['B', 'C'],
  )
  assert.deepEqual(result[0], { code: 'B', intercity: 1, local: 2, all: 3 })
  assert.deepEqual(
    stationActivity(day - 1, services).map((s) => s.code),
    ['A'],
  )
  const main = busiestStations(day)
  assert.equal(main.length, 25)
  assert(main.every((v, i) => !i || main[i - 1].intercity >= v.intercity))
  assert(main.slice(0, 2).some((s) => s.code === 'DHA'))
  const local = busiestStations(day, 'local')
  assert(local.length > 0 && local.every((s) => s.local > 0))
})

test('questions respect divisions, cities and unknown speeds', () => {
  const q = parseQuestion('Show me the fastest train passing through Sylhet Division right now?')
  assert.equal(q.mode, 'fastest')
  assert.equal(q.area.state, 'Sylhet')
  const inside = regionIndex(polygons.Sylhet).contains
  assert(inside(point('SRM')) && !inside(point('DHA')) && !inside(point('BBR')))
  const all = active(at, {})
  assert(all.length > 10)
  const here = answer(q, all, polygons)
  assert(here.every((r) => inside(r.position) && r.speedKnown && r.match && !r.halt))
  assert(here.every((r, i) => !i || here[i - 1].speed >= r.speed))
  const fake = {
    ...all[0],
    position: point('SRM'),
    match: true,
    halt: false,
    speed: 42,
    speedKnown: true,
  }
  const shuffled = [
    { ...fake, speedKnown: false, speed: 110 },
    { ...fake, position: point('DHA') },
    { ...fake, match: false },
    fake,
    { ...fake, halt: true },
  ]
  assert.deepEqual(answer(q, shuffled, polygons), [fake])
  assert.equal(answer(q, all).length, 0)
  assert.equal(parseQuestion('How many trains are near Chittagong?').area.label, 'Chattogram')
  assert.equal(parseQuestion('trains in Barisal').area.state, 'Barishal')
  assert.equal(parseQuestion('how many trains in Bangladesh').area.label, 'Across Bangladesh')
  assert.deepEqual(parseQuestion('intercity trains in Khulna').categories, ['IC'])
})

test('questions this map cannot answer are not guessed', () => {
  assert.equal(parseQuestion('longest routes tomorrow'), undefined)
  assert.equal(parseQuestion('fastest train from Dhaka to Sylhet'), undefined)
  assert.equal(parseQuestion('fastest train in Neverland').area, undefined)
  assert.equal(parseQuestion('nearest trains to me').area.me, true)
  assert.equal(parseQuestion('Padma Express'), undefined)
  assert.equal(numberQuery('Where is train 701?'), '701')
  assert.equal(numberQuery('701 tomorrow'), '701 tomorrow')
})

test('every train visible at midday belongs to the installed timetable', () => {
  for (const r of active(at, {})) {
    assert.equal(numbered.get(r.train.num), r.train)
    assert(r.position[0] > 88 && r.position[0] < 93 && r.position[1] > 20.5 && r.position[1] < 26.7)
    assert(stations[r.train.stops[r.index][0]])
  }
})
