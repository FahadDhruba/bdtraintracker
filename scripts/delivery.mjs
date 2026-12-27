import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { compact } from '../src/core/transfer.ts'
const directory = process.argv[2] || 'public/data'
const src = (name) => readFileSync(directory + '/' + name + '.bin')
const dir = directory + '/map'
mkdirSync(dir, { recursive: true })
const pack = (v) => gzipSync(JSON.stringify(v), { level: 9, mtime: 0 })
const raw = src('services'),
  tracks = src('alignments')
const data = JSON.parse(gunzipSync(raw))
const digest = createHash('sha256')
  .update(raw)
  .update(tracks)
  .update('v1')
  .digest('hex')
  .slice(0, 12)
// The whole timetable is small enough for the first view.
const preview = data
const first = data.trains
const peek = pack(preview)
writeFileSync(dir + '/start.bin', peek)
const full = pack(compact(data))
// Split the two large transfers into independently retryable CDN requests.
// A hash in the URL keeps matching chunks together across a new deployment.
function split(bytes, id, length) {
  const parts = []
  for (let i = 0; i < bytes.length; i += length) {
    const part = bytes.subarray(i, i + length)
    writeFileSync(dir + '/' + id + parts.length + '.bin', part)
    parts.push(part.length)
  }
  return parts
}
const snapshot = JSON.parse(readFileSync(directory + '/snapshot.json'))
snapshot.version = digest
snapshot.coverage = first.length
snapshot.timetable = split(full, 't', 160 * 1024)
snapshot.tracks = split(tracks, 'r', 200 * 1024)
writeFileSync(directory + '/snapshot.json', JSON.stringify(snapshot))
console.log(
  'First map',
  first.length,
  'services in',
  peek.length,
  'bytes. Full timetable',
  full.length,
  'bytes.',
)
