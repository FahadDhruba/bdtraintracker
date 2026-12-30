import { DAY } from './time.ts'
import type { Usual } from './partners.ts'
import { applyServiceWindows } from './serviceWindows.ts'
export type Point = [number, number]
export type StationRole = '' | 'J' | 'T' | 'H'
export type Station = [
  number,
  number,
  string,
  string?,
  string?,
  string?,
  string?,
  StationRole?,
  string?,
]
export type Stop = [code: string, arrive: number, depart: number]
export type Regional = [
  line: string,
  ac: number,
  cars: number,
  fast: number,
  westernTimetable: number,
]
export type Service = [string, string, string, number, Stop[], number[], Regional?]
export type Network = {
  stations: Record<string, Station>
  trains: Service[]
  asof: string
  since: string
}
export type Train = {
  num: string
  name: string
  raw: string
  cat: string
  motionClass: string
  group: number
  days: number
  firstDay?: number
  lastDay?: number
  replacedBy?: string
  previousNumber?: string
  stops: Stop[]
  from: string
  to: string
  query: string
  regional?: Regional
  times: Float64Array
  external?: boolean
  // Expected times include the delay this train usually has.
  usuallyLate: boolean
}

export const groups = [
  { name: 'Intercity', color: '#0b7a53', codes: 'IC' },
  { name: 'Mail & Express', color: '#ed8018', codes: 'ML' },
  { name: 'Commuter', color: '#0873f3', codes: 'CM' },
  { name: 'Local', color: '#8751e3', codes: 'LC' },
]
export const classes: Record<string, string> = {
  IC: 'Intercity',
  ML: 'Mail & Express',
  CM: 'Commuter',
  LC: 'Local',
}
// Short-distance services are ranked and labelled below intercity trains.
export const shortDistance = (t: Train) => t.group >= 2
// Other spellings and nearby names that people search for.
export const cityAliases: Record<string, string> = {
  DHA: 'Dacca Kamalapur Komlapur',
  DAP: 'Dhaka Biman Bandar Uttara Bimanbandar',
  JDP: 'Gazipur',
  CTG: 'Chittagong Ctg Chottogram',
  SLS: 'Chittagong Chattogram',
  CXB: 'Coxs Bazar Coxsbazar',
  JSR: 'Jessore',
  BGR: 'Bogra',
  CUM: 'Comilla',
  BRB: 'Bhairab Kishoreganj',
  CNG: 'Chapai Nawabganj Nawabganj',
  SRM: 'Srimangal Moulvibazar',
  BBR: 'Brahmanbaria B Baria',
  BHJ: 'Vanga',
  BHA: 'Vanga',
  SMM: 'Sirajganj Jamuna West',
  IBR: 'Bangabandhu Jamuna Bridge East',
  RAJ: 'Rajshahi',
  MYM: 'Mymensing',
  LHD: 'Narail',
  NRL: 'Narail',
}
export const stations: Network['stations'] = {}
export let trains: Train[] = []
export const numbered = new Map<string, Train>()
export const stationTrains = new Map<string, Train[]>()
export type StationEntry = {
  code: string
  query: string
  rank: number
  dayCalls: number
  level: number
  weight: number
}
export let stationList: StationEntry[] = []
export let stationPriority: StationEntry[] = []
export const roleName = { '': 'Station', J: 'Junction', T: 'Terminal', H: 'Halt' }
export const stationRole = (code: string) => roleName[stations[code]?.[7] || '']
const daysPerWeek = Array.from({ length: 128 }, (_, n) => n.toString(2).split('1').length - 1)
let snapshotDay = 0
// Include historical numbers in dated lookups, but count only services
// in the published timetable when describing a station or the network.
export function inTimetable(t: Train) {
  return (
    (t.firstDay === undefined || t.firstDay <= snapshotDay) &&
    (t.lastDay === undefined || t.lastDay >= snapshotDay)
  )
}
export function serviceCount(code?: string) {
  const list = code ? stationTrains.get(code) : trains
  return list?.reduce((n, t) => n + Number(inTimetable(t)), 0) ?? 0
}
function catalogEntry(code: string): StationEntry {
  // Size reflects how many trains call each week, never a passenger count.
  const services = stationTrains.get(code) || [],
    type = stations[code][7]
  let rank = 0,
    calls = 0
  for (const t of services) {
    if (!inTimetable(t)) continue
    rank++
    calls += daysPerWeek[t.days & 127]
  }
  const dayCalls = Math.round(calls / 7)
  const level =
    dayCalls >= 24 || (type === 'T' && dayCalls >= 9)
      ? 4
      : dayCalls >= 14 || (type === 'T' && dayCalls >= 4)
        ? 3
        : dayCalls >= 7 || type === 'T' || type === 'J'
          ? 2
          : type === 'H'
            ? 0
            : 1
  const weight = level * 10000 + calls + (type === 'T' ? 60 : 0)
  return { code, rank, query: locationQuery(code), dayCalls, level, weight }
}
export let asof = '',
  since = ''
export const name = (code: string) => stations[code]?.[2] || code
export const point = (code: string): Point => [stations[code][0], stations[code][1]]
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .replace(/[.,'’()\-–/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
export const numberFormat = (v: number) => Math.round(v).toLocaleString('en-GB')
export function locationQuery(code: string) {
  const [, , label, zone, division, state, native] = stations[code]
  return normalize(
    [
      code,
      label,
      cityAliases[code],
      native,
      zone,
      division,
      state,
      stationRole(code),
      stations[code]?.[7] === 'J' ? 'jn' : stations[code]?.[7] === 'T' ? 'terminus' : '',
    ].join(' '),
  )
}
export function makeTrain([num, raw, cat, days, stops, shifts, regional]: Service): Train {
  const start = stops[0][0],
    end = stops.at(-1)![0]
  const group = groups.findIndex((g) => g.codes.split(' ').includes(cat))
  const times = new Float64Array(stops.length * 2)
  for (let i = 0; i < stops.length; i++) {
    times[2 * i] = stops[i][1] + (shifts[2 * i] || 0) / 10
    times[2 * i + 1] = stops[i][2] + (shifts[2 * i + 1] || 0) / 10
  }
  return {
    num,
    name: raw,
    cat,
    motionClass: cat,
    group: Math.max(0, group),
    days,
    raw,
    stops,
    from: name(start),
    to: name(end),
    times,
    // Smaller shifts only keep the running time between two stops possible.
    usuallyLate: shifts.some((s) => s >= 50),
    regional,
    query: normalize(
      [
        num,
        raw,
        cat,
        classes[cat],
        start,
        end,
        name(start),
        name(end),
        cityAliases[start],
        cityAliases[end],
      ].join(' '),
    ),
  }
}

export function installNetwork(data: Network) {
  for (const k of Object.keys(stations)) delete stations[k]
  Object.assign(stations, data.stations)
  trains = data.trains.map(makeTrain)
  asof = data.asof
  since = data.since
  numbered.clear()
  stationTrains.clear()
  for (const t of trains) numbered.set(t.num, t)
  snapshotDay = Date.parse(asof) / DAY
  for (const t of applyServiceWindows(asof, numbered, makeTrain)) {
    numbered.set(t.num, t)
    trains.push(t)
  }
  for (const t of trains) {
    for (const [c] of t.stops) {
      let arr = stationTrains.get(c)
      if (!arr) {
        arr = []
        stationTrains.set(c, arr)
      }
      if (arr.at(-1) !== t) arr.push(t)
    }
  }
  stationList = Object.keys(stations)
    .map(catalogEntry)
    .sort((a, b) => b.rank - a.rank)
  stationPriority = stationList.slice().sort((a, b) => b.weight - a.weight)
}
export async function readBundle<T>(path: string, version: string, retry = 0) {
  const selected = path.startsWith('links/')
  const response = await fetch(
    '/data/' + path + '.bin?v=' + encodeURIComponent(version) + (retry ? '&retry=' + retry : ''),
    {
      priority: selected ? 'high' : 'auto',
      cache: retry ? 'reload' : 'default',
      signal: AbortSignal.timeout(
        path.startsWith('elevation/')
          ? 5000
          : selected
            ? retry
              ? 14500
              : 7300
            : path === 'map/start'
              ? 12000
              : 120000,
      ),
    },
  )
  if (!response.ok || !response.body) throw Error('Could not download the train data')
  const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'))
  return (await new Response(unpacked).json()) as T
}
export type StopStats = [
  arrival: number | null,
  count: number,
  departure: number | null,
  depCount: number,
  onTime: number,
  p80: number | null,
]
export type Interval = [median: number, lower: number, count: number]
export type Performance = {
  stops: StopStats[]
  history: [string, number][]
  legs?: (Interval | null)[]
  usual?: Usual
}
const reports = new Map<string, Promise<Record<string, Performance>>>()
export async function performanceFor(num: string) {
  const id = num.slice(0, 2)
  if (!reports.has(id)) {
    if (reports.size > 6) reports.delete(reports.keys().next().value!)
    reports.set(
      id,
      readBundle<Record<string, Performance>>('history/' + id, asof + '-leg3').catch((e) => {
        reports.delete(id)
        throw e
      }),
    )
  }
  return (await reports.get(id)!)?.[num]
}
