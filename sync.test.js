// node --test. A small stand-in for Supabase answers here; the script for the table is checked apart, on Postgres.
import test from 'node:test'
import assert from 'node:assert/strict'
import {connect} from './db.js'
import {connectSync, project} from './sync.js'

function server() {
  const rows = new Map(), seen = []; let pass = 0, ticket = 'r0', expired = false
  const reply = (status, body) => ({ok: status < 300, status, text: async () => body === undefined ? '' : JSON.stringify(body)})
  return {rows, seen, expire() { expired = true }, async fetch(address, {method, headers, body}) {
    const url = new URL(address), sent = body && JSON.parse(body); seen.push(method + ' ' + url.pathname)
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password' ? sent.password !== 'right' : sent.refresh_token !== ticket) return reply(400, {error_code: 'invalid_credentials'})
      expired = false; ticket = 'r' + ++pass; return reply(200, {access_token: 'a' + pass, refresh_token: ticket})
    }
    if (url.pathname === '/auth/v1/logout') return reply(204)
    if (expired || !headers.Authorization) return reply(401, {code: 'PGRST301'})
    if (method === 'POST') { for (const r of sent) if (!(rows.get(r.id)?.changed > r.changed)) rows.set(r.id, r); return reply(201) }
    const only = url.searchParams.get('id')?.match(/"((?:\\.|[^"\\])*)"/g)?.map(s => s.slice(1, -1).replace(/\\(.)/g, '$1'))
    return reply(200, [...rows.values()].filter(r => !only || only.includes(r.id)))
  }}
}
const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)} }
const wait = () => new Promise(done => setTimeout(done, 5)), form = {url: 'https://a.supabase.co/rest/v1/', key: 'sb_publishable_x', email: 'a@b.c', password: 'right'}
async function device(t, far) { const db = await connect('sync-' + Math.random()), store = memory(), sync = connectSync(db, {store, fetch: far.fetch}); t.after(() => db.close()); return {db, sync, store} }
const own = text => r => { r.name = 'Your map'; r.text = text }

test('two devices share maps, ticks and deletions', async t => {
  const far = server(), a = await device(t, far), b = await device(t, far)
  await a.db.change('check/a/"b', own('one')); await a.sync.connect(form); assert.deepEqual(await a.sync.run(), {in: [], out: 1})
  await b.sync.connect(form); assert.deepEqual(await b.sync.run(), {in: ['check/a/"b'], out: 0}); assert.equal(b.db.maps.get('check/a/"b').text, 'one')
  await wait(); await b.db.change('check/a/"b', r => { r.done.push('x') }); await b.sync.run()
  far.rows.values().next(); await a.sync.connect(form); await a.sync.run(); assert.deepEqual(a.db.maps.get('check/a/"b').done, ['x'])
  await wait(); await a.db.drop('check/a/"b'); a.sync.deleted(['check/a/"b']); await a.sync.run(); assert.equal([...far.rows.values()][0].data, null)
  await b.sync.connect(form); await b.sync.run(); assert.equal(b.db.maps.size, 0); assert.deepEqual(await b.sync.run(), {in: [], out: 0})
})
test('an old pass is renewed, and the password is never stored', async t => {
  const far = server(), a = await device(t, far); await a.sync.connect(form); await a.db.change('m', own('x')); far.expire()
  assert.equal((await a.sync.run()).out, 1); assert.ok(!a.store.getItem('knowledge-map-sync').includes('right'))
  await a.sync.leave(); assert.equal(a.sync.on(), false); assert.ok(!/r\d/.test(JSON.stringify(a.sync.state().refresh || ''))); assert.equal(a.db.maps.size, 1)
})
test('mistakes are named, and a secret key is never sent', async t => {
  const far = server(), a = await device(t, far)
  await assert.rejects(a.sync.connect({...form, password: 'wrong'}), /email or the password is wrong/); assert.equal(a.sync.on(), false)
  const n = far.seen.length, jwt = `x.${btoa('{"role":"service_role"}')}.y`
  for (const key of ['sb_secret_abc', jwt]) await assert.rejects(a.sync.connect({...form, key}), /secret key/)
  await assert.rejects(a.sync.connect({...form, url: 'https://supabase.com/dashboard/project/x'}), /dashboard/); await assert.rejects(a.sync.connect({...form, url: 'http://a.org'}), /https/)
  assert.equal(far.seen.length, n); assert.equal(project('abc.supabase.co/', 'k').url, 'https://abc.supabase.co')
})
test('damaged rows are left out', async t => {
  const far = server(), a = await device(t, far); far.rows.set('bad', {id: 'bad', changed: 9e15, gone: false, data: {id: 'bad', name: 'x', when: 9e15, done: [], set: {}}})
  await a.sync.connect(form); assert.deepEqual((await a.sync.run()).in, []); assert.equal(a.db.maps.size, 0)
})
