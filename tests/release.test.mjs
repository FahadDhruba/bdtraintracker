import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkPublic, fileIssues, missingLinks } from '../scripts/check-public.mjs'

test('private working files and embedded local details stay out of the public tree', () => {
  const content = Buffer.from('ordinary project text')
  for (const path of [
    '.env.production.local',
    'art/sample.blend',
    'wrangler.jsonc',
    'docs/launch/draft.md',
    'nested/.npmrc',
    'backup.tar.gz',
    'release/notes.md',
  ]) {
    assert.equal(fileIssues(path, content).length, 1, path)
  }
  assert.deepEqual(fileIssues('.env.example', Buffer.from('VITE_EXAMPLE=\n')), [])
  assert.equal(fileIssues('.env.example', Buffer.from('VITE_EXAMPLE=enabled')).length, 1)
  const privatePath = ['', 'Users', 'example', 'project'].join('/')
  const binary = Buffer.concat([Buffer.from([0]), Buffer.from(privatePath)])
  assert.deepEqual(fileIssues('render.png', binary), ['absolute user path'])
  assert.deepEqual(fileIssues('note.md', Buffer.from('file://' + privatePath)), [
    'absolute user path',
  ])
  assert.deepEqual(fileIssues('wrangler.example.jsonc', content), [])
})

test('the sharing check catches a sensitive staged copy without printing its value', () => {
  const root = mkdtempSync(join(tmpdir(), 'rail-map-git-test-'))
  try {
    const git = (...args) => execFileSync('git', args, { cwd: root })
    git('init', '-q')
    writeFileSync(join(root, '.gitignore'), '.env*\n')
    writeFileSync(join(root, '.env.local'), 'PRIVATE=example\n')
    const fake = 'x'.repeat(32)
    writeFileSync(join(root, 'example.txt'), 'VITE_ANALYTICS_SITE_ID=' + fake)
    git('add', '.gitignore', 'example.txt')
    writeFileSync(join(root, 'example.txt'), 'No settings\n')
    const result = checkPublic(root)
    assert.equal(result.count, 2)
    assert.deepEqual(result.issues, ['example.txt — staged embedded Cloudflare setting'])
    assert(!JSON.stringify(result).includes(fake))
    git('add', 'example.txt')
    assert.deepEqual(checkPublic(root).issues, [])
    git('add', '--force', '.env.local')
    assert.deepEqual(checkPublic(root).issues, [
      '.env.local — private or separately installed file',
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('documentation links must match the case and paths that Git publishes', () => {
  const paths = new Set(['README.md', 'docs/guide.md', 'src/ui/About.tsx', 'assets/card.png'])
  const md = [
    '[Home](../README.md#run-locally)',
    '[Source](../src/ui/)',
    '![Card](../assets/card.png)',
    '<img src="../assets/vanished.png">',
    '[Wrong case](../src/ui/about.tsx)',
    '[Remote](https://example.org)',
  ].join('\n')
  assert.deepEqual(missingLinks('docs/guide.md', md, paths), [
    '../assets/vanished.png',
    '../src/ui/about.tsx',
  ])
})
