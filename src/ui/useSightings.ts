import { useMemo } from 'react'
import type { Train } from '../core/catalog'
import type { Fixes } from '../core/motion'
import { addSighting, sightingFixes, undoSighting, type Sighting } from '../core/sightings'
import { useStored } from './preferences'

export function useSightings(local: Fixes, now: number, tracks: boolean, complete: boolean) {
  const [list, setList] = useStored<Sighting[]>('sightings', [], true)
  const saved = Array.isArray(list) ? list : []
  // Old sightings expire, so look again every ten minutes.
  const slot = Math.floor(now / 600_000)
  const fixes = useMemo(
    () => (saved.length ? sightingFixes(local, saved, Date.now()) : local),
    [local, list, slot, tracks, complete],
  )
  return {
    list: saved,
    fixes,
    add: (t: Train, s: Sighting) => setList(addSighting(saved, t, s)),
    undo: (num: string, day: number) => setList(undoSighting(saved, num, day)),
  }
}
