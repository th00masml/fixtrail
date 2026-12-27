// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {badge, prompt, ready, since} from './actions.js'

const repo = {name: 'shop', html_url: 'https://github.com/ann/shop', default_branch: 'dev/next', language: 'JavaScript', description: 'Sells & ships #1'}
const files = (...paths) => paths.map(path => ({path, type: 'blob', size: 1}))
const text = link => new URL(link[1]).searchParams.get('value')

test('missing files open on GitHub filled in', () => {
  const link = ready('No .gitignore', {repo, tree: []})
  assert.match(link[1], /^https:\/\/github\.com\/ann\/shop\/new\/dev%2Fnext\?filename=\.gitignore&value=/)
  assert.match(text(link), /^node_modules\/\n[\s\S]*\.env\n/)
  assert.match(text(ready('No README', {repo, tree: [], pkg: {scripts: {start: 'x'}}})), /^# shop\n\nSells & ships #1\n[\s\S]*npm start/)
  assert.equal(ready('Very long files', {repo, tree: []}), undefined)
})
test('the test workflow fits the project, and is left out when it would be a guess', () => {
  const make = (language, pkg, ...paths) => ready('No automatic checks', {repo: {...repo, language}, pkg, tree: files(...paths)})
  assert.match(text(make('JavaScript', {scripts: {test: 'x'}}, 'a.test.js', 'package-lock.json')), /setup-node@v7\n        with:\n          node-version: 24\n      - run: npm ci\n      - run: npm test\n$/)
  assert.match(text(make('JavaScript', undefined, 'a.test.js')), /run: node --test\n$/)
  assert.match(text(make('Python', undefined, 'test_a.py', 'requirements.txt')), /pip install -r requirements\.txt\n[\s\S]*run: pytest\n$/)
  assert.match(text(make('Go', undefined, 'a_test.go', 'go.mod')), /go test/)
  assert.equal(make('JavaScript', {}, 'a.test.js'), undefined)
  assert.equal(make('JavaScript', {scripts: {test: 'x'}}, 'a.test.js', 'yarn.lock'), undefined)
  assert.equal(make('Python', undefined, 'a.py'), undefined)
  assert.equal(make('Rust', undefined, 'tests/a.rs'), undefined)
})
test('the prompt lists every problem with its place and asks for a check first', () => {
  const f = {found: 'Text is run as code', why: 'a\nb', how: 'Use JSON.parse.', places: Array.from({length: 23}, (_, i) => ({path: 'a.js', line: i + 1}))}
  const out = prompt('ann/shop', [f, {...f, found: 'No README', places: [], repo: {name: 'two'}}])
  assert.match(out, /in ann\/shop\.[\s\S]*can be wrong[\s\S]*1\. Text is run as code\n   Why it matters: a b\n[\s\S]*Where: a\.js:1, [\s\S]*a\.js:20 and 3 more\n\n2\. No README \(two\)/)
})
test('the badge names the result and its month, and leads to a fresh check', () => {
  assert.equal(badge({full: 'ann/shop', passed: 11, total: 12}, 'https://x.org/', new Date(2026, 11, 5)), '[![Knowledge map: 11 of 12 checks](https://img.shields.io/badge/knowledge_map-11_of_12_checks%2C_Dec_2026-e6ad3c)](https://x.org/#check/ann/shop)')
})
test('a second check says what is gone and what is new', () => {
  const made = (...found) => ({about: 'x', areas: [], items: [], findings: found.map(f => ({found: f}))})
  const first = since(made('A', 'B'), undefined, '2026-12-01')
  assert.deepEqual(first, {date: '2026-12-01', found: ['A', 'B']})
  const second = made('B', 'C'); since(second, first, '2026-12-20')
  assert.deepEqual(second.items.map(i => i.name), ['No longer found: A', 'New: C'])
  assert.equal(second.about, 'Since 2026-12-01: 1 no longer found, 1 new. x')
  const same = made('A', 'B'); since(same, first); assert.equal(same.about, 'The same problems as on 2026-12-01. x'); assert.equal(same.items.length, 0)
})
