// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {added, guess, pasted, project, review, searchable, sources} from './review.js'
import {keywords, run} from './dev.js'

const names = (text, path) => review([{path, text}]).map(f => f.found)
const hits = (path, bad, good) => { assert.equal(names(bad, path).length, 1, bad); assert.deepEqual(names(good, path), [], good) }

test('works out what was pasted', () => {
  const kinds = {
    'https://github.com/expressjs/express': 'repo', 'expressjs/express': 'repo', '@expressjs': 'user', 'https://github.com/expressjs/': 'user', 'https://github.com/a?tab=repositories': 'user', '@babel/core': 'find', 'a/b c/d': 'compare', 'https://github.com/a/b vs c/d': 'compare', 'a/b,c/d, e/f': 'compare', 'a/b and more words': 'find', 'github.com/a/b.git': 'repo', 'https://github.com/a/b/tree/main/src?x=1': 'repo',
    "TypeError: Cannot read properties of undefined (reading 'map')": 'error', 'connect ECONNREFUSED 127.0.0.1:5432': 'error', 'npm ERR! code ERESOLVE': 'error',
    'Traceback (most recent call last):\n  File "a.py", line 3, in <module>\n    x = 1\nKeyError: 1': 'error',
    'const a = 1;\nif (a == 2) { throw new Error("no") }': 'code', 'def f(x=[]):\n    return x': 'code', '@@ -1 +1 @@\n-a\n+b': 'code',
    'offline markdown notes': 'find', 'react': 'find', '': '',
  }
  for (const [text, kind] of Object.entries(kinds)) assert.equal(guess(text).kind, kind, text)
  assert.deepEqual(guess('https://github.com/a/b/pull/12/files'), {kind: 'repo', owner: 'a', name: 'b', pull: '12'})
})
test('each rule finds the mistake and leaves the correct form alone', () => {
  hits('a.js', 'const apiKey = "k3j4h5k3j4h5"', 'const apiKey = process.env.API_KEY; const password = "your-password"')
  hits('a.js', 'db.query(`select * from t where id = ${id}`)', 'db.query("select * from t where id = $1", [id])')
  hits('a.py', 'cur.execute(f"select * from t where id = {id}")', 'cur.execute("select * from t where id = %s", (id,))')
  hits('a.js', 'exec(`rm ${name}`)', 'execFile("rm", [name])')
  hits('a.py', 'subprocess.run(cmd, shell=True)', 'subprocess.run(["ls", name])')
  hits('a.js', 'box.innerHTML = "<b>" + name + "</b>"', 'box.innerHTML = \'<b class="x">hi</b>\'\nbox.innerHTML = ""\nif (box.innerHTML === a) go()')
  hits('a.js', 'eval(text)', 'redis.eval(script)\nretrieval(text)')
  hits('a.py', 'requests.get(u, verify=False)', 'requests.get(u)')
  hits('a.py', 'hashlib.md5(x)', 'hashlib.sha256(x)')
  hits('a.py', 'yaml.load(f)', 'yaml.load(f, Loader=yaml.SafeLoader)\nyaml.safe_load(f)')
  hits('a.js', 'try { go() } catch (e) {}', 'try { go() } catch { /* the file is optional */ }')
  hits('a.py', 'try:\n    go()\nexcept Exception:\n    pass', 'try:\n    go()\nexcept KeyError as e:\n    log(e)')
  hits('a.js', 'list.forEach(async x => {})', 'for (const x of list) await go(x)')
  hits('a.py', 'def f(a, b=[]):\n    pass', 'def f(a, b=None):\n    pass')
  hits('a.js', 'if (a == 1) go()', 'if (a === 1 || a == null) go()')
  hits('a.js', '// TODO later', '// done')
  hits('a.js', 'x\n'.repeat(900), 'x\n'.repeat(700))
})
test('commented-out code and secrets in tests are left alone', () => {
  assert.deepEqual(names('// eval(x)\n * eval(x)', 'a.js'), [])
  assert.deepEqual(names('const password = "correct-horse"', 'test/login.js'), [])
})
test('line numbers, also in a pasted change', () => {
  assert.deepEqual(review([{path: 'a.js', text: 'a\n\n  eval(b)\neval(c)'}])[0].places.map(p => p.line), [3, 4])
  assert.deepEqual(added('@@ -10,3 +10,3 @@\n a\n-b\n+c\n d\n+e'), {text: 'c\ne', nums: [11, 13]})
  const [file] = pasted('diff --git a/x.py b/x.py\n--- a/x.py\n+++ b/x.py\n@@ -4,1 +4,2 @@\n a\n+eval(b)\n-eval(old)')
  assert.equal(file.path, 'x.py'); assert.deepEqual(review([file])[0].places, [{path: 'x.py', line: 5}])
})
test('project checks', () => {
  const f = (path, size = 1000) => ({path, size, type: 'blob'}), now = Date.parse('2026-06-01')
  const repo = {description: 'x', topics: ['y'], license: {}, stargazers_count: 1, pushed_at: '2026-05-01T00:00:00Z'}
  const good = [f('README.md'), f('a.js'), f('a.test.js'), f('.github/workflows/t.yml'), f('.gitignore')]
  assert.deepEqual(project({repo, tree: good, now}).found, [])
  const bad = project({repo: {pushed_at: '2020-01-01T00:00:00Z'}, tree: [f('a.js'), f('.env'), f('b.zip', 6e6)], now}).found.map(c => c.found)
  for (const name of ['No README', 'No licence', 'No tests found', 'No automatic checks', 'No .gitignore', 'A file that usually holds secrets', 'Files over 5 MB', 'Hard to find on GitHub', 'No changes for over a year']) assert.ok(bad.includes(name), name)
  assert.deepEqual(sources([f('src/a.js', 5), f('b.py', 9), f('dist/c.js'), f('test/d.js'), f('e.min.js'), f('f.md')]).map(s => s.path), ['b.py', 'src/a.js'])
})
test('an error loses what is private before it is searched for', () => {
  assert.equal(searchable("Uncaught TypeError: Cannot read properties of undefined (reading 'map')\n    at App (http://localhost:3000/a.js:5:1)"), 'TypeError: Cannot read properties of undefined reading map')
  const sent = searchable('Error: ENOENT: no such file, open \'/home/anna/secret/plan.txt\' for anna@firm.pl token abcdef0123456789abcdef0123')
  assert.match(sent, /ENOENT/); assert.doesNotMatch(sent, /anna|secret|firm|abcdef/)
  assert.equal(searchable('Traceback (most recent call last):\n  File "C:\\x\\a.py", line 3\n    raise ValueError\nKeyError: \'name\''), 'KeyError: name')
})
test('search words', () => assert.deepEqual(keywords('I need an app for offline notes in C#'), ['offline', 'notes', 'c#']))
test('pasted code becomes a map and never shows the secret', () => {
  const set = run('const apiKey = "k3j4h5k3j4h5";\nif (a == b) { eval(c); }')
  const ids = new Set(set.items.map(i => i.id))
  assert.ok(set.items.every(i => i.from.every(id => ids.has(id)) && set.areas[i.area] && set.kinds[i.kind]))
  assert.equal(set.items.filter(i => i.kind === 1).length, 3)
  assert.doesNotMatch(JSON.stringify(set), /k3j4h5/)
  assert.equal(run('const a = 1;\nconst b = 2;').items[0].name, 'Nothing found by these checks')
})
test('trouble with the network is explained', async () => {
  const real = globalThis.fetch, reply = (status, headers = {}, body = '{}') => new Response(body, {status, headers})
  const fails = async (answers, message) => { let n = 0; globalThis.fetch = async () => { const a = answers[Math.min(n++, answers.length - 1)]; if (!a) throw new TypeError('Failed to fetch'); return a }; await assert.rejects(async () => run('github.com/a/b'), message); return n }
  try {
    assert.equal(await fails([null], /No connection to GitHub/), 2)
    assert.equal(await fails([null, reply(404)], /Private repositories/), 2)
    await fails([reply(403, {'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.now() / 1000 + 600)})], /Try again in about 1[01] minutes/)
    await fails([reply(500)], /did not answer \(500\)/)
    await fails([reply(200, {}, '{"size": 0}')], /empty/)
  } finally { globalThis.fetch = real }
})
test('an account becomes one map with shared problems', async () => {
  const real = globalThis.fetch, repo = (name, more) => ({name, full_name: 'ann/' + name, owner: {login: 'ann'}, html_url: 'https://github.com/ann/' + name, default_branch: 'main', size: 1, pushed_at: new Date().toISOString(), stargazers_count: 0, ...more})
  let calls = 0
  globalThis.fetch = async url => {
    const body = url.includes('/users/') ? [repo('one'), repo('two'), repo('copy', {fork: true}), repo('old', {archived: true})] : url.includes('/trees/') ? {tree: [{type: 'blob', path: 'a.js', size: 9}]} : 'eval(x)'
    if (url.includes('api.github.com')) calls++
    return new Response(typeof body === 'string' ? body : JSON.stringify(body))
  }
  try {
    for (const [text, kind] of [['@ann'], ['ann', 'user']]) {
      const set = await run(text, kind), at = name => set.items.find(i => i.name === name)
      assert.deepEqual(set.items.filter(i => i.kind === 0).map(i => i.repo), ['ann/one', 'ann/two'])
      assert.deepEqual(at('No licence').from, [at('one').id, at('two').id])
      assert.equal(at('Text is run as code').links[1][1], 'https://github.com/ann/two/blob/main/a.js#L1')
      assert.equal(set.share, 'check/ann'); assert.match(set.about, /Read 2 repositories.*2 skipped/)
    }
    assert.equal(calls, 6)
    const all = globalThis.fetch, late = {status: 403, headers: {'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.now() / 1000 + 600)}}
    globalThis.fetch = async url => url.includes('ann/two/git') ? new Response('{}', late) : all(url)
    assert.match((await run('@ann')).about, /^1 repository could not be read\. GitHub limits .*Try again in about 1[01] minutes\. Read 1 repository/)
    globalThis.fetch = async () => new Response('[]'); await assert.rejects(run('@ann'), /no public repositories/)
  } finally { globalThis.fetch = real }
})
test('projects side by side share the cards they have in common', async () => {
  const real = globalThis.fetch, now = new Date().toISOString()
  const facts = {one: {pushed_at: now, stargazers_count: 5, license: {spdx_id: 'MIT'}}, two: {pushed_at: '2020-01-01T00:00:00Z', stargazers_count: 2, license: {spdx_id: 'GPL-3.0'}}}
  globalThis.fetch = async url => {
    const name = /ann\/(\w+)/.exec(url)[1], body = url.includes('/trees/') ? {tree: ['a.js', 'a.test.js', ...name === 'one' ? ['.github/workflows/t.yml'] : []].map(path => ({path, type: 'blob', size: 9}))} : {name, full_name: 'ann/' + name, html_url: 'https://github.com/ann/' + name, default_branch: 'main', ...facts[name]}
    return new Response(url.includes('raw.') ? 'go()' : JSON.stringify(body))
  }
  try {
    const set = await run('ann/one vs ann/two'), from = name => set.items.find(i => i.name === name)?.from.map(id => set.items.find(i => i.id === id).name)
    assert.deepEqual(from('Has tests'), ['ann/one', 'ann/two'])
    assert.deepEqual([from('Runs checks on every change'), from('Changed in the last three months'), from('Licence with few conditions')], [['ann/one'], ['ann/one'], ['ann/one']])
    assert.deepEqual([from('No automatic checks'), from('No changes for over a year'), from('Licence that asks you to share')], [['ann/two'], ['ann/two'], ['ann/two']])
    assert.equal(set.share, 'compare/ann/one/ann/two')
    await assert.rejects(async () => run('ann/one ann/one'), /two or three different/)
  } finally { globalThis.fetch = real }
})
test('the page script has no syntax errors', () => {
  const {status, stderr} = spawnSync(process.execPath, ['--input-type=module', '--check'], {input: readFileSync(new URL('app.js', import.meta.url)), encoding: 'utf8'})
  assert.equal(status, 0, stderr)
})
