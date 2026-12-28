// node --test. Without IndexedDB, as here, the same calls keep everything in memory; the browser part is checked in a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import {connect, mark, slim, sound, unpack} from './db.js'

const set = {name: 'A', kinds: [{name: 'k'}], areas: [{name: 'a'}], items: [{id: '1', name: 'x', text: '', kind: 0, area: 0, from: []}, {id: '2', name: 'y', text: '', kind: 0, area: 0, from: ['1']}]}
const open = async t => { const db = await connect('test-' + Math.random()); t.after(() => db.close()); return db }

test('changes, history and deleting', async t => {
  const db = await open(t); assert.equal(db.ok, false)
  await db.change('a', r => { r.name = 'A'; r.set = set }, {what: 'Checked', set})
  await db.change('a', r => { r.done.push('x') }, {what: 'Done: x'}); await db.change('b', r => { r.name = 'B' }, {what: 'Saved'})
  assert.deepEqual(db.maps.get('a').done, ['x']); assert.deepEqual((await db.history()).map(e => e.what), ['Saved', 'Done: x', 'Checked'])
  await db.drop('a'); assert.deepEqual((await db.history()).map(e => e.map), ['b']); await db.drop(); assert.equal(db.maps.size, 0)
})
test('a copy moves to another browser, and the later change wins', async t => {
  const one = await open(t), two = await open(t)
  await one.change('a', r => { r.name = 'A'; r.set = set }, {what: 'Checked'}); const early = await one.backup()
  await new Promise(done => setTimeout(done, 5)); await one.change('a', r => { r.done.push('x') }, {what: 'Done: x'})
  assert.equal(await two.restore(await one.backup()), 1); assert.deepEqual(two.maps.get('a').done, ['x'])
  assert.equal(await two.restore(early), 0); assert.deepEqual(two.maps.get('a').done, ['x']); assert.equal((await two.history()).length, 2)
})
test('damaged or foreign files are refused', () => {
  assert.throws(() => unpack('hello'), /not a copy/); assert.throws(() => unpack('{"format":"knowledge-map","version":2,"maps":[],"log":[]}'), /newer version/)
  assert.ok(sound(set))
  for (const bad of [null, {}, {...set, kinds: []}, {...set, items: [{...set.items[1]}]}, {...set, items: [{...set.items[0], kind: 7}]}]) assert.equal(sound(bad), false)
  assert.equal(unpack(JSON.stringify({format: 'knowledge-map', version: 1, log: [], maps: [{id: 'a', name: 'A', when: 1, done: [], set: {}}, {id: 'b', name: 'B', when: 1, done: []}]})).maps.length, 1)
})
test('only what is needed is kept', () => {
  assert.deepEqual(slim({done: new Set(['x']), findings: [{repo: {name: 'r', full_name: 'o/r', owner: {}}}]}), {findings: [{repo: {name: 'r', full_name: 'o/r'}}]})
  assert.equal(mark('abc'), mark('abc')); assert.notEqual(mark('abc'), mark('abd'))
})
