// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {EFFORT, URGENCY, help, ideas, manual} from './library.js'
import {project} from './review.js'
import {ready} from './actions.js'
import {run} from './dev.js'

const files = (...paths) => paths.map(path => ({path, type: 'blob', size: 1})), repo = {name: 'shop', topics: ['store'], language: 'JavaScript', default_branch: 'main', html_url: 'https://github.com/ann/shop'}

test('every finding has an entry, and every entry a finding', () => {
  const code = ['review.js', 'dev.js'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  const found = [...new Set([...code.matchAll(/found: '([^']+)', why/g)].map(m => m[1]))].filter(f => !/^(A large change|Code changed without tests|No description)$/.test(f))
  const listed = [...readFileSync(new URL('library.js', import.meta.url), 'utf8').matchAll(/^  '([^']+)': \[/gm)].map(m => m[1])
  assert.deepEqual(found.toSorted(), listed.toSorted())
  for (const f of found) { const {facts, links} = help({found: f, area: 'Safety'}); assert.equal(facts.Urgency, 'Now'); assert.ok(URGENCY.includes(facts.Urgency) && EFFORT.includes(facts.Effort)); for (const [label, url, part] of links) assert.ok(label && part && url.startsWith('https://')) }
})
test('an error leads to the manual', () => {
  const at = t => manual(t).map(m => m.title)
  assert.deepEqual(at("TypeError: Cannot read properties of undefined (reading 'map')"), ['MDN: reading from undefined or null'])
  assert.deepEqual(at('connect ECONNREFUSED 127.0.0.1:5432'), ['Node.js: error codes']); assert.deepEqual(at("KeyError: 'name'"), ['Python: built-in exceptions']); assert.deepEqual(at('it is slow'), [])
})
test('extensions follow from the files', () => {
  const titles = (tree, pkg, more) => ideas({repo: {...repo, ...more}, tree: files(...tree), pkg}).steps.map(s => s.title)
  assert.deepEqual(titles(['index.html', 'app.js']), ['Show a live version', 'Make the page installable'])
  assert.deepEqual(titles(['index.html', 'manifest.webmanifest'], undefined, {homepage: 'https://x.org'}), [])
  assert.deepEqual(titles(['index.js'], {main: 'index.js'}), ['Publish type definitions', 'Add a folder with examples', 'Update packages automatically', 'Keep a list of changes'])
  assert.deepEqual(titles(['main.py', 'requirements.txt', 'CHANGELOG.md', '.github/dependabot.yml']), ['Offer a container'])
  assert.match(new URL(ready('Update packages automatically', {repo, tree: files('package.json', '.github/workflows/a.yml')})[1]).searchParams.get('value'), /package-ecosystem: npm[\s\S]*package-ecosystem: github-actions/)
})
test('what similar projects offer is counted, without dull or own topics', () => {
  const similar = [['cli', 'store', 'javascript'], ['cli', 'plugin'], ['cli', 'plugin'], ['shop']].map((topics, i) => ({full_name: 'x/' + i, topics}))
  assert.deepEqual(ideas({repo, tree: [], similar}).offers.map(o => [o.topic, o.repos.length, o.of]), [['cli', 3, 4]])
})
test('pasted code gets urgency, effort, solutions and articles', () => {
  const set = run('const q = db.query(`select * from t where id = ${id}`);\nif (a == b) { go(q); }'), at = n => set.items.find(i => i.name === n)
  assert.deepEqual(at('A database query glued from text').facts, {Urgency: 'Now', Effort: 'About an hour', Places: 1})
  assert.ok(at('Pass values as query parameters').links.some(l => l[2] === 'Solutions')); assert.ok(at('OWASP: SQL injection').links.some(l => l[2] === 'Articles'))
  assert.equal(at('Pasted code').facts.Urgency, 'Now'); assert.equal(at('Pasted code').facts.Effort, 'Minutes')
  assert.ok(set.items.every(i => i.facts?.Urgency))
})
