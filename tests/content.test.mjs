import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { read } from './data.mjs'
import { regionIndex } from '../src/core/questions.ts'
import { features } from '../src/core/features.ts'
import { site } from '../src/core/site.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const walk = (dir) =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name)
    return statSync(join(root, path)).isDirectory() ? walk(path) : [path]
  })

test('no Indian railway names or services remain in the app', () => {
  // The credit to the original author is required and stays.
  const words =
    /\b(?:TrainRadar|trainradar\.co\.in|Loko|lokox|NTES|IRCTC|Indian Railways|Vande Bharat|Rajdhani|Shatabdi|Mumbai|Bengaluru|Kolkata Metro|Asia\/Kolkata)\b/i
  const files = ['index.html', ...walk('src'), ...walk('public')].filter((f) =>
    /\.(?:html|css|tsx?|json|txt|svg|webmanifest|xml)$|_headers$/.test(f),
  )
  assert(files.length > 50)
  for (const file of files) {
    const lines = readFileSync(join(root, file), 'utf8').split('\n')
    for (const [i, line] of lines.entries()) {
      const hit = line.match(words)?.[0]
      const credit = /^trainradar$/i.test(hit) && file === 'src/ui/About.tsx'
      assert(!hit || credit, `${file}:${i + 1} ${hit}`)
    }
  }
})

test('parts without Bangladesh content are switched off', () => {
  assert.deepEqual(
    Object.entries(features).filter(([, on]) => on),
    [],
  )
})

test('the public name is the same everywhere', () => {
  for (const file of ['index.html', 'public/404.html', 'public/site.webmanifest'])
    assert(readFileSync(join(root, file), 'utf8').includes(site.name), file)
  const manifest = JSON.parse(readFileSync(join(root, 'public/site.webmanifest'), 'utf8'))
  for (const icon of manifest.icons) assert(existsSync(join(root, 'public', icon.src)), icon.src)
})

test('the country outline covers its cities and leaves its neighbours out', () => {
  const { contains, bounds } = regionIndex(read('boundaries').country.coordinates)
  for (const [name, p] of [
    ['Dhaka', [90.426, 23.732]],
    ['Teknaf', [92.3, 20.87]],
    ['Tetulia', [88.35, 26.48]],
    ['Bandarban', [92.22, 22.19]],
    ['Bhola', [90.7, 22.5]],
  ])
    assert(contains(p), name)
  for (const [name, p] of [
    ['Kolkata', [88.36, 22.57]],
    ['Agartala', [91.28, 23.83]],
    ['Siliguri', [88.43, 26.71]],
    ['Sittwe', [92.9, 20.15]],
    ['Bay of Bengal', [90.5, 21]],
  ])
    assert(!contains(p), name)
  assert(bounds[0] > 87.9 && bounds[1] > 20.5 && bounds[2] < 92.8 && bounds[3] < 26.7)
})

test('the picture shown while loading matches the full map', () => {
  const overview = JSON.parse(readFileSync(join(root, 'src/overview.json'), 'utf8'))
  assert.deepEqual(Object.keys(overview).sort(), ['borders', 'country', 'edge', 'land', 'states'])
  for (const paths of Object.values(overview))
    assert(paths.length && paths.every((l) => l.length >= 4 && l.every(Number.isFinite)))
})
