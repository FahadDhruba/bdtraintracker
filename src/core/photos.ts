import records from './photographs.json' with { type: 'json' }
import type { Train } from './catalog.ts'
export type ImageId = string
export type Photo = {
  caption: string
  author: string
  license: string
  url: string
  credit?: string
  extension?: string
  thumbnail?: string
}
export type Frame = { id: ImageId; subject: string }
export type Album = { frames: Frame[]; index: number }
export const photos: Record<ImageId, Photo> = records
export function imagePath(id: ImageId, small = false) {
  const entry = photos[id]
  const thumbnail = small && entry.thumbnail !== ''
  return (
    '/photos/' +
    (thumbnail ? 'thumb/' : '') +
    id +
    '.' +
    (thumbnail ? entry.thumbnail || 'jpg' : entry.extension || 'jpg')
  )
}
export function licensePath(license: string) {
  if (license === 'CC0') return 'https://creativecommons.org/publicdomain/zero/1.0/'
  const [, kind, version] = license.split(' ')
  return 'https://creativecommons.org/licenses/' + kind.toLowerCase() + '/' + version + '/'
}
export function stationImage(code: string): ImageId | undefined {
  return /^[A-Z0-9]+$/.test(code) && Object.hasOwn(photos, code) ? code : undefined
}
// Photographs of a numbered service. A photograph cannot establish today's
// locomotive, livery or coaches.
const service: Record<string, ImageId[]> = {}
// Return both directions. An archive image establishes the route pairing
// without claiming which departure or trainset appears in the photograph.
export function archiveNumbers(id: ImageId) {
  return Object.keys(service).filter((n) => service[n].includes(id))
}
export const enginePhotos: ImageId[] = []
export const landmarkPhotos: ImageId[] = []
export const tracksidePhotos: Record<string, ImageId | undefined> = {}
export function coachAlbum(_code: string): Frame[] {
  return []
}
export function placeAlbum(id: string): Frame[] {
  const photo = tracksidePhotos[id]
  return photo ? frames('Landmark archive', [photo]) : []
}
export const crossingPhotos: Record<string, ImageId[]> = {}
export function frames(subject: string, ids: ImageId[]): Frame[] {
  return ids.map((id) => ({ id, subject }))
}
export function trainAlbum(t: Train): Frame[] {
  return frames('Service archive', t.external ? [] : (service[t.num] ?? []))
}
export function stationAlbum(code: string): Frame[] {
  const id = stationImage(code)
  return id ? [{ id, subject: 'Station archive' }] : []
}
