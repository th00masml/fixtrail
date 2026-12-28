// Optional: keeps the maps in the visitor's own Supabase project too, so that several devices share them.
// The browser's database stays the main one. For each map the later change wins, and a deleted map is remembered as deleted.
import {MAPS, clean} from './db.js'

const PLACE = 'knowledge-map-sync', TABLE = '/rest/v1/knowledge_maps'
const chunks = (list, n) => list.length ? [list.slice(0, n), ...chunks(list.slice(n), n)] : []

// The project address and the public key, or an error that says what to change. Nothing is sent before this check.
export function project(address, key) {
  let url; try { url = new URL(/^https?:/.test(address.trim()) ? address.trim() : 'https://' + address.trim()) } catch { throw new Error('This is not a web address. Copy the Project URL from Supabase.') }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('The address has to start with https.')
  if (/^(?:www\.)?supabase\.com$/.test(url.hostname)) throw new Error('This is the address of the dashboard. Copy the Project URL, which ends with supabase.co.')
  key = key.trim(); let role = ''; try { role = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role } catch { /* the newer keys are not in this form */ }
  if (/^sb_secret_/.test(key) || role === 'service_role') throw new Error('This is the secret key. It opens the whole database, so never paste it into a page. Use the publishable key.')
  if (!key) throw new Error('Paste the publishable key.')
  return {url: url.origin, key}
}

export function connectSync(db, {store = localStorage, fetch = (...a) => globalThis.fetch(...a)} = {}) {
  const get = () => { try { return JSON.parse(store.getItem(PLACE)) || {} } catch { return {} } }
  const set = part => { const now = {...get(), ...part}; store.setItem(PLACE, JSON.stringify(now)); return now }
  let token = null

  async function call(path, {method = 'GET', body, headers = {}} = {}, at = get()) {
    let answer
    try { answer = await fetch(at.url + path, {method, headers: {apikey: at.key, ...token ? {Authorization: 'Bearer ' + token} : {}, ...body ? {'Content-Type': 'application/json'} : {}, ...headers}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000)}) }
    catch { throw new Error('Supabase does not answer. Check the address and the internet. A free project may be paused: open it in the dashboard and restore it.') }
    const text = await answer.text(); let said = null; try { said = text ? JSON.parse(text) : null } catch { /* not every error is JSON */ }
    if (answer.ok) return said
    throw Object.assign(new Error(explain(answer.status, said)), {status: answer.status})
  }
  function explain(status, said) {
    const code = said?.error_code || said?.code || ''
    if (code === 'invalid_credentials') return 'The email or the password is wrong. Use the user you added in step 3, not your Supabase account.'
    if (code === 'email_not_confirmed') return 'This user is not confirmed. In step 3, turn on Auto Confirm User.'
    if (['PGRST205', '42P01', '42501'].includes(code)) return 'The table is missing or closed. Run the script from step 2 in the SQL Editor.'
    if (status === 401 || status === 403) return 'Supabase refused the key. Copy the publishable key again.'
    return `Supabase answered with an error (${status}). ${said?.msg || said?.message || ''}`.trim()
  }
  async function refresh() {
    token = null
    try { const s = await call('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: get().refresh}}); token = s.access_token; set({refresh: s.refresh_token}) }
    catch (error) { if ([400, 401, 403].includes(error.status)) { set({refresh: null}); throw new Error('You were signed out. Connect again.') } throw error }
  }
  // The pass lasts about an hour, so a refused request is tried once more with a new one.
  async function ask(...what) { if (!token) await refresh(); try { return await call(...what) } catch (error) { if (error.status !== 401) throw error; await refresh(); return call(...what) } }
  // One tab at a time.
  const alone = work => globalThis.navigator?.locks ? navigator.locks.request(PLACE, work) : work()

  async function exchange() {
    const far = new Map((await ask(TABLE + '?select=id,changed,gone&order=changed.desc')).map(r => [r.id, r])), gone = get().gone || {}
    const kept = [...db.maps.values()].filter(r => r.set).map(r => r.when).sort((a, b) => b - a), oldest = kept.length >= MAPS ? kept[MAPS - 1] : 0
    const newer = [...far.values()].filter(r => r.changed > Math.max(db.maps.get(r.id)?.when || 0, gone[r.id] || 0))
    const drop = newer.filter(r => r.gone && db.maps.has(r.id)).map(r => r.id), pull = newer.filter(r => !r.gone && (db.maps.has(r.id) || r.changed > oldest)).slice(0, MAPS * 2).map(r => r.id)
    const got = []
    for (const ids of chunks(pull, 10)) got.push(...await ask(`${TABLE}?select=data&id=in.(${encodeURIComponent(ids.map(id => `"${id.replace(/[\\"]/g, '\\$&')}"`).join(','))})`))
    const send = [...db.maps.values()].filter(r => r.when > (far.get(r.id)?.changed || 0)).map(r => ({id: r.id, changed: r.when, gone: false, data: r}))
    for (const [id, when] of Object.entries(gone)) if (!db.maps.has(id) && far.has(id) && !far.get(id).gone && when >= far.get(id).changed) send.push({id, changed: when, gone: true, data: null})
    const take = clean(got.map(r => r.data)); await db.take(take, drop)
    for (const rows of chunks(send, 10)) await ask(TABLE + '?on_conflict=owner,id', {method: 'POST', body: rows, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}})
    // Forget what was deleted here once the server knows. Deletions made meanwhile stay for the next time.
    set({gone: Object.fromEntries(Object.entries(get().gone || {}).filter(([id, when]) => gone[id] !== when)), last: Date.now()})
    return {in: [...take.map(r => r.id), ...drop], out: send.length}
  }
  return {
    state: get, on: () => !!get().refresh,
    async connect({url, key, email, password}) {
      const at = project(url, key); token = null
      const s = await call('/auth/v1/token?grant_type=password', {method: 'POST', body: {email: email.trim(), password}}, at)
      token = s.access_token
      try { await call(TABLE + '?select=id&limit=1', {}, at) } catch (error) { token = null; throw error }
      set({...at, email: email.trim(), refresh: s.refresh_token, gone: {}, last: 0})
    },
    run: () => alone(async () => get().refresh ? exchange() : {in: [], out: 0}),
    deleted(ids) { if (get().refresh) set({gone: {...get().gone, ...Object.fromEntries(ids.map(id => [id, Date.now()]))}}) },
    // Stops here. The maps stay in both places.
    async leave() { const at = get(); try { if (at.refresh) await ask('/auth/v1/logout?scope=local', {method: 'POST'}) } catch { /* leaving works offline too */ } token = null; store.setItem(PLACE, JSON.stringify({url: at.url, key: at.key, email: at.email})) },
  }
}
