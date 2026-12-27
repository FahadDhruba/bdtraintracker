import { normalize, stationList, stations, point, name, readBundle, type Point } from './catalog.ts'
import { km, route } from './geometry.ts'
import { type Run } from './motion.ts'

export type Regions = Record<string, number[][][]>
type Area = {
  label: string
  center?: Point
  radius?: number
  state?: string
  me?: boolean
  ambiguous?: string[]
}
export type Question = {
  mode: 'fastest' | 'longest' | 'nearby' | 'count' | 'show'
  categories: string[]
  family: string
  location: string
  area?: Area
  limit?: number
}
const familyRules: [RegExp, string, string][] = [
  [/\bintercity(?: express)?\b/, 'Intercity', 'IC'],
  [/\bmails?(?: (?:and )?express)?\b/, 'Mail & Express', 'ML'],
  [/\bcommuters?\b/, 'Commuter', 'CM'],
  [/\blocals?\b/, 'Local', 'LC'],
]
const cities: Record<string, [string, string, number]> = {
  dhaka: ['Dhaka', 'DHA', 20],
  chattogram: ['Chattogram', 'CTG', 18],
  khulna: ['Khulna', 'KHL', 15],
  rajshahi: ['Rajshahi', 'RAJ', 15],
  sylhet: ['Sylhet', 'SYL', 15],
  rangpur: ['Rangpur', 'RNG', 15],
  mymensingh: ['Mymensingh', 'MYM', 15],
  cumilla: ['Cumilla', 'CUM', 12],
  bogura: ['Bogura', 'BGR', 12],
  jashore: ['Jashore', 'JSR', 12],
  dinajpur: ['Dinajpur', 'DNJ', 12],
  gazipur: ['Gazipur', 'JDP', 12],
  "cox's bazar": ["Cox's Bazar", 'CXB', 12],
}
const aliases: Record<string, string> = {
  dacca: 'dhaka',
  chittagong: 'chattogram',
  ctg: 'chattogram',
  comilla: 'cumilla',
  bogra: 'bogura',
  jessore: 'jashore',
  barisal: 'barishal',
  'cox s bazar': "cox's bazar",
  'coxs bazar': "cox's bazar",
  coxsbazar: "cox's bazar",
  kamalapur: 'dhaka',
  airport: 'dhaka airport',
  'biman bandar': 'dhaka airport',
}
// Divisions of Bangladesh, as named in the station data and regions.bin.
export const regionNames = [
  'Barishal',
  'Chattogram',
  'Dhaka',
  'Khulna',
  'Mymensingh',
  'Rajshahi',
  'Rangpur',
  'Sylhet',
]
const states = new Map(regionNames.map((s) => [normalize(s), s]))
let source: Promise<Regions> | undefined
export function regions() {
  source ??= readBundle<Regions>('regions', 'bd1').catch((e) => {
    source = undefined
    throw e
  })
  return source
}
function areaFor(text: string): Area | undefined {
  if (text === 'me' || text === 'my location' || text === 'here')
    return { label: 'Near me', radius: 10, me: true }
  if (
    !text ||
    [
      'bangladesh',
      'the country',
      'the whole country',
      'all bangladesh',
      'the map',
      'across bangladesh',
      'nationwide',
    ].includes(text)
  )
    return { label: 'Across Bangladesh' }
  const station = /\b(?:station|junction|jn|terminus|terminal)$/.test(text)
  const region = / division$/.test(text)
  const value = text
    .replace(/(?: railway)? station$| division$/, '')
    .replace(/\s+(?:junction|jn|terminus|terminal)$/, '')
  const key = Object.hasOwn(aliases, value) ? aliases[value] : value
  if (!station) {
    // A city and its division share a name. Use the city unless asked.
    const state = states.get(key)
    if (state && (region || !Object.hasOwn(cities, key)))
      return { label: state + ' Division', state }
    const city = Object.hasOwn(cities, key) ? cities[key] : undefined
    if (city && stations[city[1]])
      return { label: city[0], center: point(city[1]), radius: city[2] }
  }
  const code = key.toUpperCase()
  const exact = Object.hasOwn(stations, code)
    ? [code]
    : stationList.filter((s) => normalize(name(s.code)) === key).map((s) => s.code)
  if (exact.length > 1) return { label: text, ambiguous: exact }
  if (exact.length === 1) return { label: name(exact[0]), center: point(exact[0]), radius: 3 }
  return
}

// Let a direct question use the regular train-number lookup and remote
// schedule check. Do not strip a location, requested date or second number.
export function numberQuery(term: string) {
  const match = term.match(
    /^(?:(?:where(?:'s| is)|track|find|locate|show(?: me)?|running status of)\s+)?(?:train\s*(?:no\.?|number|#)?\s*)?(\d{1,4}[a-z]?)(?:\s+(?:right now|now|running status|status))?\s*\??$/i,
  )
  return match?.[1].toUpperCase() ?? term
}

// Deliberately finite vocabulary. Unrecognised geography, qualifiers or future
// times must never silently become a nationwide, current-time search.
export function parseQuestion(input: string): Question | undefined {
  let text = normalize(input.replace(/[?!"’]/g, ' ').replaceAll('&', ' and '))
  if (!text || text.length > 160) return
  text = text.replace(/\b(closest|nearest)( trains?)? to (me|my location)\b/, '$1$2 near $3')
  if (
    !/\b(fastest|longest|quickest|nearest|closest|how many|show|which|passing|running|currently|now|near|around|in|at|through|across|inside|within|by)\b/.test(
      text,
    )
  )
    return
  if (
    /\b(tomorrow|yesterday|tonight|from|between|next|before|after|delayed|late|seats|fare|price|pm|am|to|today|this morning|schedule|timetable|yday)\b/.test(
      text,
    )
  )
    return
  const fastest = /\b(fastest|quickest)\b/.test(text),
    longest = /\blongest\b/.test(text)
  const nearest = /\b(nearest|closest)\b/.test(text),
    count = /\bhow many\b/.test(text)
  if ([fastest, longest, nearest, count].filter(Boolean).length > 1) return
  const top = text.match(/\btop (\d{1,2})\b/)
  if (top && Number(top[1]) === 0) return
  const rule = familyRules.find(([r]) => r.test(text))
  if (!rule && !fastest && !longest && !nearest && !/\btrains?\b/.test(text)) return
  if (rule) text = text.replace(rule[0], ' ')
  text = text
    .replace(
      /\b(?:please|can you|show me|tell me|find me|give me|what s|whats|what is|what are|what|which|how many|top \d{1,2}|trains?|show|find|fastest|longest|quickest|nearest|closest|right now|at the moment|currently|now|are|is|there|running|passing|going|travelling|traveling|moving|operating|right away)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()
  text = text
    .replace(
      /^(?:the |a )?(?:passing )?(?:through|in|near|around|by|at|across|over|within|inside|via) /,
      '',
    )
    .replace(/^(?:the|a)$/, '')
    .replace(/^the (?!country|map)/, '')
  if (/^(?:near|around|in|at|by|through|across|via|within|inside)$/.test(text)) return
  if (!text && nearest) text = 'me'
  const area = areaFor(text)
  if (
    !area &&
    !fastest &&
    !longest &&
    !count &&
    !nearest &&
    !rule &&
    !/\b(trains? (?:in|passing|near|at|through))\b/i.test(input)
  )
    return
  return {
    mode: count ? 'count' : fastest ? 'fastest' : longest ? 'longest' : nearest ? 'nearby' : 'show',
    family: rule?.[1] || '',
    categories: rule?.[2].split(' ') || [],
    location: text,
    area,
    limit: top ? Number(top[1]) : undefined,
  }
}

// Build a narrow band of possible ring crossings per latitude. The index only
// serves point-in-polygon queries and is never used to draw country borders.
type RegionIndex = { contains: (p: Point) => boolean; bounds: [number, number, number, number] }
const prepared = new WeakMap<number[][][], RegionIndex>()
export function regionIndex(paths: number[][][]): RegionIndex {
  const cached = prepared.get(paths)
  if (cached) return cached
  const rows = new Map<number, number[]>()
  const bounds: [number, number, number, number] = [180, 90, -180, -90]
  for (const rings of paths)
    for (const ring of rings) {
      let x = 0,
        y = 0
      for (let i = 0; i < ring.length; i += 2) {
        const a = x / 1e4,
          b = y / 1e4
        x += ring[i]
        y += ring[i + 1]
        const c = x / 1e4,
          d = y / 1e4
        bounds[0] = Math.min(bounds[0], c)
        bounds[1] = Math.min(bounds[1], d)
        bounds[2] = Math.max(bounds[2], c)
        bounds[3] = Math.max(bounds[3], d)
        if (!i || b === d) continue
        for (let k = Math.floor(Math.min(b, d) * 10); k <= Math.floor(Math.max(b, d) * 10); k++) {
          const row = rows.get(k) ?? []
          row.push(a, b, c, d)
          rows.set(k, row)
        }
      }
    }
  function contains([x, y]: Point) {
    if (x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3]) return false
    const row = rows.get(Math.floor(y * 10))
    if (!row) return false
    let inside = false
    for (let i = 0; i < row.length; i += 4) {
      const ax = row[i],
        ay = row[i + 1],
        bx = row[i + 2],
        by = row[i + 3]
      if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside
    }
    return inside
  }
  const result = { contains, bounds }
  prepared.set(paths, result)
  return result
}
export function answer(q: Question, all: Run[], regions?: Regions, location?: Point) {
  const area = q.area,
    center = area?.me ? location : area?.center
  const polygon = area?.state && regions?.[area.state]
  if (!area || area.ambiguous || (area.state && !polygon) || (area.me && !center)) return []
  const test = polygon ? regionIndex(polygon).contains : undefined
  const found = all.filter((r) => {
    if (
      q.categories.length &&
      !q.categories.includes(r.train.cat) &&
      !q.categories.includes(r.train.motionClass)
    )
      return false
    if ((test || center) && !r.match && !r.halt) return false
    if (q.mode === 'fastest' && (r.halt || !r.match || !r.speedKnown || r.speed <= 0)) return false
    if (test && !test(r.position)) return false
    if (center && km(center, r.position) > (area.radius || 10)) return false
    return true
  })
  return found
    .map((r) => ({
      r,
      value:
        q.mode === 'longest'
          ? route(r.train).total
          : q.mode === 'fastest'
            ? r.speed
            : center
              ? -km(center, r.position)
              : 0,
    }))
    .sort(
      (a, b) =>
        b.value - a.value ||
        Number(a.r.halt) - Number(b.r.halt) ||
        a.r.train.num.localeCompare(b.r.train.num),
    )
    .map((v) => v.r)
}
