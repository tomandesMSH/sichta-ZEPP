import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { docsFiles } from '../tools/sync-docs.mjs'

test('docs/lib is in sync with shared/ (run npm run docs)', () => {
  for (const [name, text] of Object.entries(docsFiles())) {
    assert.equal(readFileSync(new URL('../docs/lib/' + name, import.meta.url), 'utf8'), text, name)
  }
})

test('example file parses without errors', async () => {
  const { parse } = await import('../shared/sichta.js')
  const r = parse(readFileSync(new URL('../examples/rozpis.sichta', import.meta.url), 'utf8'), { today: '2026-12-20' })
  assert.deepEqual(r.errors, [])
  assert.equal(r.shifts.length, 27)
})
