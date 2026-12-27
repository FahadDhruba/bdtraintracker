import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const text = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

// Cloudflare reads public/_headers and Vercel reads vercel.json.
test('both hosts send the same security and caching rules', () => {
  const expected = []
  for (const line of text('public/_headers').split('\n').filter(Boolean)) {
    if (/^\S/.test(line)) {
      const source = line.trim().replaceAll('.', '\\.').replaceAll('*', '(.*)')
      expected.push({ source, headers: [] })
      continue
    }
    const [, key, value] = line.match(/^\s+([\w-]+):\s*(.+)$/)
    expected.at(-1).headers.push({ key, value })
  }
  assert(expected.length > 4)
  assert.deepEqual(JSON.parse(text('vercel.json')).headers, expected)
})
