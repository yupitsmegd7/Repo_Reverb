import { test } from 'node:test'
import assert from 'node:assert/strict'
import { valueTrace } from '../src/analysis/valueTrace.ts'

function proof(excerpt, path = 'index.js') {
  return { path, excerpt, startLine: 17, endLine: 16 + excerpt.split('\n').length }
}
const slug = proof('export default function slug(text) { return text.replaceAll(" ", "-") }')
const example = 'The README shows slug turning “hello dogs” into “hello-dogs”.'

test('a README pair counts only when the helper and its result both match', () => {
  const trace = valueTrace(slug, example)
  assert.equal(trace.basis, 'documented')
  assert.equal(trace.input, 'hello dogs')
  assert.deepEqual(trace.steps, [{ line: 17, action: 'Replace every space with “-”.', value: 'hello-dogs' }])
  for (const wrong of [undefined, example.replace('slug', 'other'), example.replace('hello-dogs', 'dogs'),
    example.replaceAll('hello', 'password')]) {
    const fallback = valueTrace(slug, wrong)
    assert.equal(fallback.basis, 'illustrative')
    assert.equal(fallback.input, 'Hello World')
    assert.equal(fallback.steps[0].value, 'Hello-World')
  }
})

test('each method in a TypeScript chain gets its own result and source line', () => {
  const evidence = proof(`export const slug = (input: string): string => {
  const clean: string = input.trim().toLowerCase()
  return clean.replaceAll(' ', '-')
}`, 'src/slugs.ts')
  const trace = valueTrace(evidence)
  assert.equal(trace.input, '  Hello World  ')
  assert.deepEqual(trace.steps.map(s => [s.line, s.value]),
    [[18, 'Hello World'], [18, 'hello world'], [19, 'hello-world']])
  assert.match(trace.steps[1].action, /Save the result as clean/)
  assert.match(valueTrace(evidence, example).steps[0].action, /unchanged/)
})

test('Python follows named intermediate values through a separate return', () => {
  const evidence = proof(`def slug(word: str) -> str:
    clean = word.strip()
    lower = clean.lower()
    out = lower.replace(" ", "-")
    return out`, 'helpers.py')
  const trace = valueTrace(evidence)
  assert.deepEqual(trace.steps.map(s => [s.line, s.value]),
    [[18, 'Hello World'], [19, 'hello world'], [20, 'hello-world'], [21, 'hello-world']])
  assert.match(trace.steps.at(-1).action, /Return/)
})

test('JS replaces the first match while Python replaces every match', () => {
  const js = proof(`const join = text => text.replace(' ', '')`)
  const py = proof(`def join(text): return text.replace(' ', '')`, 'main.py')
  const pair = 'The README shows join turning “a b c” into “ab c”.'
  assert.equal(valueTrace(js, pair).steps[0].value, 'ab c')
  assert.equal(valueTrace(py, pair.replace('“ab c”', '“abc”')).steps[0].value, 'abc')
})

test('unsupported or incomplete helpers never yield partial results', () => {
  for (const body of [
    'if (x) return x.trim()', 'return x.trim().normalize()', 'return x.trim().replace(/-/g,"")',
    'return x.replace(" ", callback)', 'return x.trim() + suffix', 'return x.trim() // ...',
    'function nested() { return x.trim() }', 'const clean = x.trim(); return x.toLowerCase()',
    'return x.trim(); return x.toUpperCase()', 'return x.trim().replace("secret", "-")',
  ]) assert.equal(valueTrace(proof('function slug(x) { '+body+' }')), undefined, body)
  assert.equal(valueTrace(proof('function slug(x) { return x.trim()')), undefined)
  assert.equal(valueTrace(proof('function slug(x, y) { return x.trim() }')), undefined)
  assert.equal(valueTrace(proof('def slug(x):\n    if x:\n        return x.strip()', 'a.py')), undefined)
  assert.equal(valueTrace(proof('def slug(x):\n    def nested(x):\n        return x.strip()', 'a.py')), undefined)
})
