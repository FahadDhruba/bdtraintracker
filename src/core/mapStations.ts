import { name } from './catalog.ts'

// Keep familiar landmarks in the national view, without preferring a
// particular delay rating or highlighting today's answer to the puzzle.
export const overviewStations = [
  'DHA',
  'CTG',
  'KHL',
  'RAJ',
  'SYL',
  'RNG',
  'MYM',
  'CXB',
  'DNJ',
  'JSR',
  'BGR',
  'CUM',
  'NOA',
  'PCG',
  'GPG',
  'PBN',
]
export const stationOrder = new Map(overviewStations.map((code, i) => [code, i]))
const short: Record<string, string> = {
  DAP: 'Airport',
  DWB: 'Dewanganj',
  SBZ: 'Sirajganj',
  JML: 'Jamalpur',
  GRM: 'Gouripur',
  SMM: 'Monsur Ali',
  BHJ: 'Bhanga Jn',
}
export function pinName(code: string, limit = 14) {
  const label = short[code] || name(code).replace(/ Junction$| Terminus$| Central$/i, '')
  return label.length > limit ? code : label
}
