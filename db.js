// The database. It lives in this browser (IndexedDB), so it needs no server and no account.
// maps: one record per map {id, name, when, done, view?, check?, and set for a check or text for your own table}
// log: every change {n, map, name, when, what, and set or text when the map can go back to it}
export const MAPS = 50, LOG = 200
const FORMAT = 'knowledge-map'
const ask = request => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = () => no(request.error) })

export async function connect(name = FORMAT) {
  const maps = new Map(), heard = globalThis.BroadcastChannel ? new BroadcastChannel(name) : null
  let base = null, log = []
  try {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('maps', {keyPath: 'id'}); request.result.createObjectStore('log', {keyPath: 'n', autoIncrement: true}) }
    base = await ask(request)
    // Let a newer version of the page change the database while this one is open.
    base.onversionchange = () => base.close()
  } catch { /* some private windows allow no database: changes then last until the page is closed */ }

  // Runs work on both stores. Either all of it is saved or none.
  const both = work => new Promise((yes, no) => {
    const t = base.transaction(['maps', 'log'], 'readwrite'); let result
    t.oncomplete = () => yes(result); t.onabort = t.onerror = () => no(t.error)
    Promise.resolve(work(t.objectStore('maps'), t.objectStore('log'))).then(r => { result = r }, error => { try { t.abort() } catch { /* already stopped */ } no(error) })
  })
  const read = async () => { maps.clear(); if (base) for (const r of await ask(base.transaction('maps').objectStore('maps').getAll())) maps.set(r.id, r) }
  await read()
  const db = {
    maps, ok: !!base, onchange: null,
    close() { heard?.close(); base?.close() },
    // Changes one record. It is read again inside the transaction, so two open tabs do not undo each other.
    async change(id, fn, entry) {
      const make = old => { const r = {done: [], ...old, id, when: Date.now()}; fn(r); return r }
      const line = r => ({map: id, name: r.name, when: r.when, ...entry})
      if (!base) { const r = make(maps.get(id)); maps.set(id, r); if (entry) log = [...log, {n: (log.at(-1)?.n || 0) + 1, ...line(r)}].slice(-LOG); return r }
      const gone = [], r = await both(async (m, l) => {
        const r = make(await ask(m.get(id))); m.put(r)
        if (entry) { l.add(line(r)); const keys = await ask(l.getAllKeys()); for (const n of keys.slice(0, -LOG)) l.delete(n) }
        const old = [...maps.values()].filter(o => o.set && o.id !== id).sort((a, b) => b.when - a.when).slice(MAPS - 1)
        if (r.set) for (const o of old) { m.delete(o.id); gone.push(o.id) }
        return r
      })
      maps.set(id, r); for (const id of gone) maps.delete(id)
      heard?.postMessage(id); return r
    },
    history: async () => (base ? await ask(base.transaction('log').objectStore('log').getAll()) : [...log]).reverse(),
    // Deletes a map with its history, or everything.
    async drop(id) {
      if (base) await both(async (m, l) => {
        if (!id) { m.clear(); l.clear(); return }
        m.delete(id); for (const e of await ask(l.getAll())) if (e.map === id) l.delete(e.n)
      })
      log = log.filter(e => id && e.map !== id); if (id) maps.delete(id); else maps.clear()
      heard?.postMessage(id || '')
    },
    // Records that came from another device keep their time, so they are not sent back.
    async take(records, gone = []) {
      const newer = records.filter(r => !(maps.get(r.id)?.when >= r.when)), lines = newer.filter(r => r.set || r.text).map(r => ({map: r.id, name: r.name, when: r.when, what: 'Synced from another device', ...r.set ? {set: r.set} : {text: r.text}}))
      if (!newer.length && !gone.length) return
      if (base) { await both(async (m, l) => { for (const r of newer) { const now = await ask(m.get(r.id)); if (!(now?.when >= r.when)) m.put(r) } for (const id of gone) m.delete(id); for (const e of lines) l.add(e) }); await read() }
      else { for (const r of newer) maps.set(r.id, r); for (const id of gone) maps.delete(id); log = [...log, ...lines.map((e, i) => ({n: (log.at(-1)?.n || 0) + 1 + i, ...e}))].slice(-LOG) }
      heard?.postMessage('')
    },
    async backup() { return JSON.stringify({format: FORMAT, version: 1, saved: new Date().toISOString(), maps: [...maps.values()], log: (await db.history()).reverse()}) },
    // Adds a copy to what is here. For a map in both, the one changed later stays.
    async restore(text) {
      const copy = unpack(text), here = new Set((await db.history()).map(e => `${e.when} ${e.map} ${e.what}`)), add = copy.log.filter(e => !here.has(`${e.when} ${e.map} ${e.what}`)).map(({n, ...e}) => e)
      const newer = copy.maps.filter(r => !(maps.get(r.id)?.when >= r.when))
      if (base) { await both(async (m, l) => { for (const r of newer) m.put(r); for (const e of add) l.add(e) }); await read() }
      else { for (const r of newer) maps.set(r.id, r); log = [...log, ...add].sort((a, b) => a.when - b.when).map((e, i) => ({...e, n: i + 1})) }
      heard?.postMessage(''); return newer.length
    },
  }
  if (heard) heard.onmessage = async () => { await read(); db.onchange?.() }
  return db
}

// Whether a map can be drawn: a damaged file must not stop the page from opening.
export function sound(set) {
  if (!set || typeof set.name !== 'string' || ![set.kinds, set.areas, set.items].every(Array.isArray) || !set.kinds.length || !set.areas.length) return false
  const ids = new Set(set.items.map(i => i?.id)), named = list => list.every(x => typeof x?.name === 'string')
  return named(set.kinds) && named(set.areas) && ids.size === set.items.length && (set.facts === undefined || Array.isArray(set.facts) && named(set.facts)) && set.items.every(i =>
    typeof i.id === 'string' && typeof i.name === 'string' && typeof i.text === 'string' && set.kinds[i.kind] && set.areas[i.area] && Array.isArray(i.from) && i.from.every(id => ids.has(id)) && (i.links === undefined || Array.isArray(i.links) && i.links.every(Array.isArray)))
}
const fits = r => typeof r?.when === 'number' && typeof r.name === 'string' && (r.set === undefined || sound(r.set)) && (r.text === undefined || typeof r.text === 'string')
export const clean = records => records.filter(r => fits(r) && typeof r.id === 'string' && Array.isArray(r.done))
export function unpack(text) {
  let copy; try { copy = JSON.parse(text) } catch { /* said below */ }
  if (copy?.format !== FORMAT || !Array.isArray(copy.maps) || !Array.isArray(copy.log)) throw new Error('This is not a copy made by this page. Choose the file from "Save a copy".')
  if (copy.version !== 1) throw new Error('This copy was made by a newer version of the page. Reload the page and try again.')
  return {maps: clean(copy.maps), log: copy.log.filter(e => fits(e) && typeof e.map === 'string' && typeof e.what === 'string')}
}

// What a check needs to be shown again. GitHub's full description of a repository is not part of it.
export const slim = ({done, ...set}) => JSON.parse(JSON.stringify(set, (key, value) => key === 'repo' && value?.full_name ? {name: value.name, full_name: value.full_name} : value))
// A name for pasted text, so the same text finds its ticks again without the text being kept.
export function mark(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (const c of text) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677) }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
