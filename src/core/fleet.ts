import type { Train } from './catalog.ts'
import type { Fix } from './motion.ts'

export type Stock = {
  title: string
  kind: string
  style: 'fast' | 'commuter' | 'loco' | 'freight'
  blurb: string
  facts: [string, string][]
  cars?: number
  coaches?: string[]
  source?: string
  sourceName?: string
  reference?: boolean
}
export function stock(_t: Train, fix?: Fix): Stock {
  const coaches = fix?.coaches
  return {
    title: 'Locomotive & coaches',
    kind: 'Conventional train',
    style: 'loco',
    coaches,
    cars: coaches?.length,
    reference: true,
    facts: [],
    blurb: 'The locomotive and coaches working this departure haven’t been confirmed.',
  }
}
// Bangladesh Railway marks coaches with Bangla letters. Add their classes here
// once a published coach plan is available.
export function coachName(_code: string) {
  return 'Coach'
}
