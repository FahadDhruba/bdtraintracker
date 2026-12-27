import type { Network } from './catalog.ts'
import type { Rails } from './geometry.ts'

// Bangladesh Railway numbers have one to four digits. The key is the start of
// the number, so a shared link downloads ten services at most.
// This is a download choice only. Every train still uses the same snapshot.
export const trainNumber = /^\d{1,4}[A-Z]?$/
export const linkKey = (num: string) =>
  trainNumber.test(num)
    ? num
        .replace(/[A-Z]$/, '')
        .padStart(4, '0')
        .slice(0, 3)
    : undefined

export type LinkData = { network: Network; rails: Rails; version: string }

export function mergeLink(preview: Network, link: Network): Network {
  const ids = new Set(preview.trains.map((t) => t[0]))
  return {
    ...preview,
    stations: { ...preview.stations, ...link.stations },
    trains: [...preview.trains, ...link.trains.filter((t) => !ids.has(t[0]))],
  }
}

// Each compact rail extract numbers its own polylines from one. Rebase
// signed references while keeping both train directions usable.
export function mergeRails(earlier: Rails | undefined, next: Rails): Rails {
  if (!earlier) return next
  const offset = earlier.lines.length
  const routes = { ...earlier.routes }
  for (const [pair, path] of Object.entries(next.routes)) {
    if (routes[pair]) continue
    routes[pair] = path.map((id) => (id > 0 ? id + offset : id - offset))
  }
  return {
    lines: earlier.lines.concat(next.lines),
    flags: earlier.flags.concat(next.flags),
    routes,
    boxes: { ...earlier.boxes, ...next.boxes },
  }
}
