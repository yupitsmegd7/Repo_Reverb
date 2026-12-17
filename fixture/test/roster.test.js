import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { trimRoster, parseRows } from '../src/roster.js'

const load = name => parseRows(readFileSync(new URL('../examples/' + name + '.csv', import.meta.url), 'utf8'))

test('trims spaces and lowercases email for comparison, retaining the original first row', () => {
  const rows = load('guests')
  assert.equal(rows[2].email, ' ava@example.org ')
  const { kept, summary } = trimRoster(rows)
  assert.deepEqual(kept, [rows[0], rows[1]])
  assert.equal(summary, '3 rows, 2 unique emails, 1 duplicate')
})

test('retains all rows when the third email changes', () => {
  const rows = load('distinct')
  const { kept, summary } = trimRoster(rows)
  assert.deepEqual(kept, rows)
  assert.equal(summary, '3 rows, 3 unique emails, 0 duplicates')
})
