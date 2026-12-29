// One set of items, three ways to file it. Changing a control only changes where each card belongs;
// the cards then travel to their new place, so the reader can follow what moved.
import {STARTER, decode, readTable, writeCsv, writeTable} from './table.js'
import {run} from './dev.js'
import {guess} from './review.js'
import {groups, shown, sorter} from './sort.js'
import {checklist, finished, todo} from './panel.js'
import {connect, mark as fingerprint, slim, sound} from './db.js'
import {connectSync} from './sync.js'
import {badge, prompt, since} from './actions.js'

const GUIDE = '#bugs' // The address of the guide in guide.js. The map with the same name opens at #bugs/.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
// The tool waits until someone leaves the guide.
while (location.hash === GUIDE) await new Promise(leave => addEventListener('hashchange', leave, {once: true}))

const $ = id => document.getElementById(id)
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'path')
// Leaves a card on the right and enters the next one on the left; swaps sides when the target lies behind.
const link = (a, b) => {
  const ay = a.y + a.h / 2, by = b.y + b.h / 2, ar = a.x + a.w, br = b.x + b.w
  if (b.x >= ar - 8) return curve(ar, ay, b.x, by)
  if (a.x >= br - 8) return curve(br, by, a.x, ay)
  return `M${ar} ${ay}C${ar + 40} ${ay} ${br + 40} ${by} ${br} ${by}`
}
const curve = (x1, y1, x2, y2) => { const k = Math.max(36, Math.abs(x2 - x1) / 2); return `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}` }

const form = $('controls'), dataName = () => form.data.value
const maps = new Map(), OWN = 'mine'
const db = await connect(), sync = connectSync(db)
let set, N = [], L = [], T = [], done = new Set(), current

/* ---- data: data/maps.json lists the files; a visitor's own table stays in this browser ---- */
async function get(file) {
  const answer = await fetch('data/' + file)
  if (!answer.ok) throw new Error(`data/${file}: ${answer.status}`)
  if (file.endsWith('.json')) return answer.json()
  try { return {name: file.replace(/\.\w+$/, '').replace(/[-_]/g, ' '), about: '', ...readTable(decode(await answer.arrayBuffer()))} }
  catch (error) { throw new Error(`data/${file}: ${error.message}`) }
}
const own = text => { const made = readTable(text); return {name: 'Your map', about: 'Your own data.', ...made} }
const saved = () => db.maps.get(OWN)?.text
const time = when => new Date(when).toLocaleString('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})
function menu(value) {
  // Saved checks come after the samples, the latest first.
  const all = [...maps], checks = all.filter(([, m]) => m.answer).sort((a, b) => (db.maps.get(b[0])?.when || 0) - (db.maps.get(a[0])?.when || 0))
  form.data.replaceChildren(...all.filter(([, m]) => !m.answer).map(([id, m]) => el('option', {value: id, textContent: m.name})),
    ...checks.length ? [el('optgroup', {label: 'Saved checks'}, ...checks.map(([id, m]) => el('option', {value: id, textContent: `${m.name}, ${time(db.maps.get(id)?.when || Date.now())}`})))] : [])
  if (maps.has(value)) form.data.value = value
  $('edit').textContent = maps.has(OWN) ? 'Edit yours' : 'Add yours'
}

function choices() {
  const facts = set.facts || [], fill = (select, list) => { const was = select.value; select.replaceChildren(...list.map(([value, textContent]) => el('option', {value, textContent}))); if (list.some(([v]) => v === was)) select.value = was }
  fill(form.by, [['area', 'area'], ['kind', 'kind'], ['links', 'number of links'], ...facts.filter(f => f.group).map(f => ['fact:' + f.name, f.name.toLowerCase()])])
  // One list for the area and for each fact with few values, with the number of cards beside each value.
  const only = [['Area', set.areas.map((a, i) => [String(i), a.name, set.items.filter(n => n.area === i).length])], ...facts.filter(f => f.group).map(f => [f.name, (f.order || [...new Set(set.items.map(i => i.facts?.[f.name]).filter(Boolean))].sort()).map(v => [v, v, set.items.filter(i => i.facts?.[f.name] === v).length])])]
  $('only').replaceChildren(...only.map(([name, values]) => [name, values.filter(v => v[2])]).filter(([, values]) => values.length > 1).map(([name, values]) =>
    el('label', {className: 'pair'}, name, el('select', {name: 'only:' + name}, el('option', {value: '', textContent: 'any'}), ...values.map(([value, text, n]) => el('option', {value, textContent: `${text} (${n})`}))))))
  fill(form.sort, [['links', 'most linked'], ['name', 'name'], ['listed', 'order added'], ...facts.map(f => ['fact:' + f.name, f.name.toLowerCase()])])
}
function load() {
  current = dataName(); set = maps.get(current)
  $('more').hidden = !set.answer; $('about').textContent = set.about; $('title').textContent = set.name
  choices(); arrange(db.maps.get(current)?.view); kept(); $('again').hidden = !set.share; $('edges').replaceChildren(); $('cards').replaceChildren()
  const last = set.kinds.length - 1, tint = i => i === last && last ? 3 : i % 3
  $('kinds').replaceChildren(...set.kinds.map((k, i) => el('label', {className: 'k' + tint(i)}, el('input', {type: 'checkbox', name: 'keep', value: i, checked: true}), k.name, el('small', {textContent: set.items.filter(n => n.kind === i).length}))))
  N = set.items.map(item => { const end = item.kind === last && last > 0; return {...item, end, tint: tint(item.kind), u: 0, x: 0, y: 0, w: end ? 196 : 162, h: end ? 52 : 44} })
  const at = new Map(N.map(n => [n.id, n]))
  L = N.flatMap(b => b.from.map(id => ({a: at.get(id), b})))
  for (const l of L) { l.a.u++; l.b.u++; l.el = $('edges').appendChild(svg()) }
  for (const n of N) {
    n.find = `${n.name} ${n.text} ${set.kinds[n.kind].name} ${set.areas[n.area].name} ${Object.entries(n.facts || {}).map(f => f.join(' ')).join(' ')}`.toLowerCase()
    n.el = $('cards').appendChild(el('button', {type: 'button', title: n.name, className: `card k${n.tint}${n.end ? ' end' : ''}`}, el('span', {textContent: n.name}), el('small', {textContent: n.u})))
    n.el.setAttribute('aria-label', `${n.name}, ${set.kinds[n.kind].name}, ${n.u} links`)
    n.el.onclick = () => { if (!moved) pick(n) }
  }
  list()
}
// The groups and the order chosen for this map last time.
function arrange(view) {
  if (!view) return
  for (const name of ['by', 'sort']) if ([...form[name].options].some(o => o.value === view[name])) form[name].value = view[name]
  form.flip.checked = !!view.flip
}
function kept(failed) {
  const r = db.maps.get(current); $('kept').classList.toggle('bad', !!failed || !db.ok)
  $('kept').textContent = failed ? 'This change could not be saved. Free some space, or save a copy from History.' : !db.ok ? 'This browser allows no database. Changes last until you close the page.' : r ? `Saved ${time(r.when)}${sync.on() ? ', synced' : ''}` : 'Your changes are saved as you make them.'
}
// Every change goes through here. An entry with "what" is also written to the history.
const save = (id, fn, entry) => db.change(id, r => { r.name = maps.get(id)?.name || r.name || id; fn(r) }, entry).then(() => { kept(); soon() }, () => kept(true))
function list() {
  T = todo(set); done = set.done ||= new Set(db.maps.get(current)?.done)
  $('todo').hidden = $('hide').hidden = $('take-list').hidden = !T.length; form.hide.checked = false
  $('take-link').hidden = !address() || dataName() === OWN
  const urgent = s => (set.facts || []).filter(f => f.order && s.facts?.[f.name]).map(f => s.facts[f.name]).join(', ')
  $('steps').replaceChildren(...T.map(s => el('div', {className: 'todo'}, el('input', {type: 'checkbox', name: 'done', value: s.name, checked: done.has(s.name), ariaLabel: 'Done: ' + s.name}),
    el('button', {type: 'button', onclick: () => { const n = N.find(n => n.id === s.id); if (!n.show) reset(); if (n !== sel) pick(n) }}, s.name, el('small', {textContent: urgent(s)})))))
  $('steps').scrollTop = 0; tick()
}
function tick() {
  const n = T.filter(s => done.has(s.name)).length
  $('progress').textContent = n === T.length ? 'All done' : `${n} of ${T.length} done`; $('bar').max = T.length || 1; $('bar').value = n
  for (const n of N) n.el.classList.toggle('done', T.some(s => s.id === n.id) && done.has(n.name))
}
function mark(box) {
  done[box.checked ? 'add' : 'delete'](box.value); tick()
  save(current, r => { const d = new Set(r.done); d[box.checked ? 'add' : 'delete'](box.value); r.done = [...d] }, {what: `${box.checked ? 'Done' : 'Not done'}: ${box.value}`})
}
// Shows a map from the list; every way of changing the map goes through here.
function show(name) { pick(null); menu(name); load(); reset(); history.replaceState(null, '', hash()); wire() }
const address = () => set.answer ? set.share || '' : dataName()
const hash = () => { const h = '#' + address(); return h === GUIDE ? h + '/' : h }

const view = $('view'), phone = matchMedia('(max-width:820px)'), still = matchMedia('(prefers-reduced-motion:reduce)')
let cam = {x: 0, y: 0, k: 1}, size = {w: 1, h: 1}, sel = null, moved = false, frame = 0

/* ---- filing: which group, which column, which order ---- */
const FILE = {
  area: () => set.areas.map((a, i) => ({...a, has: n => n.area === i})),
  kind: () => set.kinds.map((k, i) => ({...k, has: n => n.kind === i})),
  links: () => [['No links', 'Not connected yet', 0, 0], ['1 link', 'Specific to one job', 1, 1], ['2 links', 'Starting to connect', 2, 2], ['3 links', 'Hard to do without', 3, 3], ['4 links or more', 'What everything rests on', 4, 1e9]]
    .map(([name, about, lo, hi]) => ({name, about, has: n => !n.end && n.u >= lo && n.u <= hi}))
    .concat(set.kinds.length > 1 ? {...set.kinds.at(-1), has: n => n.end} : []),
}

function columns(items, by) {
  if (by === 'area' || by.startsWith('fact:')) {
    const step = n => phone.matches ? Math.floor(n.kind * 2 / set.kinds.length) : n.kind
    return set.kinds.map((_, s) => items.filter(n => step(n) === s)).filter(c => c.length)
  }
  const rows = phone.matches ? Math.ceil(items.length / 2) : 11, out = []
  for (let i = 0; i < items.length; i += rows) out.push(items.slice(i, i + rows))
  return out
}

function file(animate = true) {
  const s = Object.fromEntries(new FormData(form)), keep = new FormData(form).getAll('keep'), words = s.q.toLowerCase().split(/\s+/).filter(Boolean)
  const only = Object.entries(s).filter(([name, v]) => name.startsWith('only:') && v).map(([name, v]) => name === 'only:Area' ? n => String(n.area) === v : n => n.facts?.[name.slice(5)] === v), gone = s.hide ? finished(set, T, done) : new Set()
  for (const n of N) n.show = keep.includes(String(n.kind)) && words.every(w => n.find.includes(w)) && only.every(ok => ok(n)) && !gone.has(n.id)
  $('clear').hidden = !words.length && !only.length && !s.hide && keep.length === set.kinds.length
  if (sel && !sel.show) pick(null)
  const order = sorter(s.sort.replace(/^fact:/, ''), set.facts, !!s.flip), lanes = s.by === 'area' || s.by.startsWith('fact:'), filed = lanes && s.by !== 'area' ? groups(set.facts.find(f => 'fact:' + f.name === s.by), N) : FILE[s.by]()
  const frames = filed.map(g => {
    const items = N.filter(n => n.show && g.has(n)).sort((a, b) => (lanes && a.kind - b.kind) || order(a, b))
    const cols = columns(items, s.by); let x = 20, h = 0
    for (const c of cols) {
      let y = 82
      for (const n of c) { n.gx = x; n.gy = y; y += n.h + 9 }
      x += Math.max(...c.map(n => n.w)) + 34; h = Math.max(h, y)
    }
    return {...g, items, w: Math.max(x - 14, 270), h: h + 9}
  }).filter(g => g.items.length)

  // Try every number of frames per row and take the one that shows the text largest.
  const box = view.getBoundingClientRect(); let best = null
  for (let per = 1; per <= (phone.matches ? 1 : Math.max(1, frames.length)); per++) {
    let y = 0, w = 0; const at = []
    for (let i = 0; i < frames.length; i += per) {
      const row = frames.slice(i, i + per); let x = 0
      for (const g of row) { at.push([x, y]); x += g.w + 26 }
      w = Math.max(w, x - 26); y += Math.max(...row.map(g => g.h)) + 26
    }
    const k = Math.min(box.width / w, box.height / (y - 26))
    if (!best || k > best.k) best = {k, at, w, h: y - 26}
  }
  size = best || {w: 1, h: 1}
  frames.forEach((g, i) => { [g.x, g.y] = best.at[i]; for (const n of g.items) { n.tx = g.x + n.gx; n.ty = g.y + n.gy } })
  $('frames').replaceChildren(...frames.map(g => {
    const f = el('section', {className: 'frame'}, el('h3', {textContent: g.name}), el('p', {textContent: g.about}))
    f.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px`; return f
  }))
  const shown = N.filter(n => n.show)
  $('count').textContent = shown.length === N.length ? `${N.length} cards` : `${shown.length} of ${N.length} cards`
  $('none').hidden = shown.length > 0
  for (const n of N) n.el.hidden = !n.show
  for (const l of L) l.el.style.display = l.a.show && l.b.show ? '' : 'none'
  travel(shown, animate && !still.matches); fit()
}

function travel(shown, animate) {
  cancelAnimationFrame(frame)
  for (const n of shown) { n.fx = n.x; n.fy = n.y }
  const start = performance.now()
  const step = now => {
    const t = animate ? Math.min(1, Math.max(0, now - start) / 750) : 1, e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
    for (const n of shown) { n.x = n.fx + (n.tx - n.fx) * e; n.y = n.fy + (n.ty - n.fy) * e; n.el.style.transform = `translate(${n.x}px,${n.y}px)` }
    for (const {a, b, el} of L) if (a.show && b.show) el.setAttribute('d', link(a, b))
    if (t < 1) frame = requestAnimationFrame(step)
  }
  step(start)
}

/* ---- trace: everything a card stands on, and everything it feeds ---- */
function trace(n) {
  const on = new Set([n]), used = new Set()
  for (const [from, to] of [['b', 'a'], ['a', 'b']]) {
    const queue = [n], seen = new Set(queue)
    for (const c of queue) for (const l of L) if (l[from] === c && l.a.show && l.b.show) {
      used.add(l); on.add(l[to]); if (!seen.has(l[to])) { seen.add(l[to]); queue.push(l[to]) }
    }
  }
  return {on, used}
}

function pick(n) {
  if (!n && !sel) return
  sel = n === sel ? null : n
  const {on, used} = sel ? trace(sel) : {on: new Set(), used: new Set()}
  $('world').classList.toggle('pick', !!sel)
  for (const c of N) { c.el.classList.toggle('on', on.has(c)); c.el.classList.toggle('sel', c === sel); c.el.setAttribute('aria-pressed', c === sel) }
  for (const l of L) l.el.setAttribute('class', used.has(l) ? `on k${l.a.tint}` : '')
  $('info').hidden = !sel
  history.replaceState(null, '', sel && !set.answer ? `#${address()}/${sel.id}` : hash())
  if (!sel) return
  $('info').className = `node k${sel.tint}`
  $('i-t').textContent = set.kinds[sel.kind].name; $('i-n').textContent = sel.name; $('i-d').textContent = sel.text
  $('i-f').replaceChildren(...Object.entries(sel.facts || {}).flatMap(([name, value]) => [el('dt', {textContent: name}), el('dd', {textContent: shown(value)})]))
  const card = sel
  let part = ''
  $('i-o').replaceChildren(...(card.links || []).filter(([, url]) => /^https?:\/\//.test(url)).flatMap(([label, url, under = '']) => {
    const head = under && under !== part ? [el('h4', {textContent: under})] : []; part = under
    return [...head, el('a', {href: url, target: '_blank', rel: 'noopener', textContent: label})]
  }),
    ...card.repo ? [el('button', {type: 'button', className: 'main', textContent: 'Check this repository', onclick: () => help(card.repo)})] : [],
    ...card.findings ? [el('button', {type: 'button', className: 'main', textContent: 'Copy prompt for AI', onclick: () => { steps(); copy(prompt(set.name, card.findings)) }})] : [])
  const list = (title, items) => items.length ? [el('h4', {textContent: title}), ...items.map(m => el('button', {type: 'button', className: 'k' + m.tint, textContent: m.name, onclick: () => { if (!m.show) reset(); pick(m) }}))] : []
  $('i-l').replaceChildren(
    ...list('Stands on', L.filter(l => l.b === sel).map(l => l.a)),
    ...list('Feeds into', L.filter(l => l.a === sel).map(l => l.b)))
  $('info').querySelector('.body').scrollTop = 0
  // If the card would sit under the panel or outside the view, move the map just far enough.
  const w = view.clientWidth - (phone.matches ? 0 : 340), h = view.clientHeight * (phone.matches ? .42 : 1), x = cam.x + sel.tx * cam.k, y = cam.y + sel.ty * cam.k
  const shift = (from, length, room) => Math.max(Math.min(0, room - 20 - from - length), 20 - from) * (from < 20 || from + length > room - 20)
  cam.x += shift(x, sel.w * cam.k, w); cam.y += shift(y, sel.h * cam.k, h); draw()
}
function reset() { form.q.value = ''; for (const c of $('kinds').querySelectorAll('input')) c.checked = true; for (const c of $('only').querySelectorAll('select')) c.value = ''; form.hide.checked = false; file() }

/* ---- camera ---- */
function draw() {
  $('world').style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`
}
function fit() {
  const w = view.clientWidth, h = view.clientHeight, pad = phone.matches ? 10 : 22
  cam.k = phone.matches ? (w - 2 * pad) / size.w : Math.min(1.25, (w - 2 * pad) / size.w, (h - 2 * pad) / size.h)
  cam.x = (w - size.w * cam.k) / 2; cam.y = phone.matches ? pad : (h - size.h * cam.k) / 2; draw()
}
function zoom(f, x = view.clientWidth / 2, y = view.clientHeight / 2) {
  const k = Math.min(3, Math.max(.2, cam.k * f)); cam.x = x - (x - cam.x) * k / cam.k; cam.y = y - (y - cam.y) * k / cam.k; cam.k = k; draw()
}
const fingers = new Map()
view.addEventListener('pointerdown', e => { if (!fingers.size) moved = false; fingers.set(e.pointerId, {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY}) })
addEventListener('pointermove', e => {
  const p = fingers.get(e.pointerId); if (!p) return
  const two = fingers.size === 2 && [...fingers.values()], gap = () => Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y), was = two && gap()
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY
  if (!moved && Math.hypot(p.x - p.sx, p.y - p.sy) < 5) { p.x -= dx; p.y -= dy; return }
  moved = true; view.classList.add('drag')
  if (two) { const r = view.getBoundingClientRect(); zoom(gap() / was, (two[0].x + two[1].x) / 2 - r.x, (two[0].y + two[1].y) / 2 - r.y) }
  cam.x += dx / fingers.size; cam.y += dy / fingers.size; draw()
})
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { fingers.delete(e.pointerId); if (!fingers.size) view.classList.remove('drag') })
view.addEventListener('wheel', e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0014), e.clientX - r.x, e.clientY - r.y) }, {passive: false})
view.addEventListener('click', e => { if (!moved && sel && !e.target.closest('.card')) pick(null) })
// Tabbing to a card outside the view must not scroll the clipped box; bring it in with the camera instead.
view.addEventListener('scroll', () => { view.scrollLeft = view.scrollTop = 0 })
$('in').onclick = () => zoom(1.3); $('out').onclick = () => zoom(1 / 1.3); $('fit').onclick = fit; $('x').onclick = () => { const n = sel; pick(null); n.el.focus({preventScroll: true}) }
addEventListener('keydown', e => { if (e.key === 'Escape' && sel) $('x').click() })

/* ---- wires from the control nodes to the output node ---- */
const wires = [...form.querySelectorAll('[data-wire]')].map((node, i) => {
  const port = $('output').appendChild(el('i', {className: 'port'})); port.style.top = 58 + i * 26 + 'px'
  return {node, port, el: $('wires').appendChild(svg())}
})
function wire() {
  for (const w of wires) { if (w.node.hidden) { w.el.removeAttribute('d'); continue } const a = w.node.getBoundingClientRect(), b = w.port.getBoundingClientRect(); w.el.setAttribute('d', curve(a.right + 6, a.top + a.height / 2, b.left, b.top + 5)) }
}
form.addEventListener('input', e => {
  const w = wires.find(w => w.node.contains(e.target)); w.el.classList.add('hit'); clearTimeout(w.t); w.t = setTimeout(() => w.el.classList.remove('hit'), 900)
  if (e.target.name === 'data') show(dataName())
  else { if (e.target.name === 'done') mark(e.target); if (['by', 'sort', 'flip'].includes(e.target.name)) save(current, r => { r.view = {by: form.by.value, sort: form.sort.value, flip: form.flip.checked} }); if (e.target.name !== 'done' || form.hide.checked) file() }
})
// Enter in the search box opens the best match.
form.addEventListener('submit', e => { e.preventDefault(); const n = form.q.value.trim() && N.filter(n => n.show).sort((a, b) => b.name.toLowerCase().includes(form.q.value.trim().toLowerCase()) - a.name.toLowerCase().includes(form.q.value.trim().toLowerCase()) || b.u - a.u)[0]; if (n && n !== sel) pick(n) })
$('all').onclick = reset; $('clear').onclick = () => { reset(); form.q.focus() }
// Every part of the panel folds. On a phone they start folded and one is open at a time, so the map keeps its room.
const parts = [...form.querySelectorAll('fieldset')], FOLD = 'knowledge-map-folded'
function fold(part, shut) { part.classList.toggle('shut', shut); part.querySelector('legend button').setAttribute('aria-expanded', !shut) }
function folds() { let shut = innerHeight < 1000 ? ['take'] : []; try { shut = JSON.parse(localStorage.getItem(FOLD)) || shut } catch { /* as they start */ } for (const p of parts) fold(p, phone.matches || shut.includes(p.dataset.wire)); wire() }
for (const p of parts) p.querySelector('legend button').onclick = () => {
  const shut = !p.classList.contains('shut'); if (phone.matches && !shut) for (const o of parts) fold(o, true)
  fold(p, shut); wire(); if (phone.matches) return p.scrollIntoView({block: 'nearest', inline: 'nearest'})
  try { localStorage.setItem(FOLD, JSON.stringify(parts.filter(p => p.classList.contains('shut')).map(p => p.dataset.wire))) } catch { /* open again next time */ }
}
phone.addEventListener('change', folds); folds()
addEventListener('keydown', e => { if (e.key === '/' && location.hash !== GUIDE && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input:not([type=checkbox]),textarea,select,dialog')) { e.preventDefault(); fold(form.q.closest('fieldset'), false); wire(); form.q.focus() } })
$('dock').addEventListener('scroll', wire)

/* ---- help for developers: one box, and the page works out what was pasted ---- */
const paste = $('paste'), tell = (text, bad = false) => { $('ask-state').textContent = text; $('ask-state').classList.toggle('bad', bad) }
const PLAN = {
  '': ['Check', ''], repo: ['Check repository', 'Reads the public code from GitHub. Package names go to OSV, the public list of security holes, and its topics to dev.to for articles.'],
  user: ['Check account', 'Reads the public repositories of this account from GitHub. Package names go to OSV, the public list of security holes.'],
  compare: ['Compare', 'Reads the public code of each from GitHub. Package names go to OSV, the public list of security holes.'],
  code: ['Check code', 'Your code stays in this browser. Nothing is sent.'],
  error: ['Find solutions', 'Sends only the error message to Stack Overflow and GitHub, without paths and addresses.'],
  find: ['Find repositories', 'Sends these words to GitHub and dev.to.'],
}
let busy = 0
const kind = () => paste.value.trim() ? $('as').value || guess(paste.value).kind : ''
function plan() {
  busy++; $('ask').setAttribute('aria-busy', false)
  const [verb, note] = PLAN[kind()]; $('go').textContent = kind() === 'repo' && guess(paste.value).pull ? 'Check pull request' : verb; $('go').disabled = !kind(); tell(note)
  // The box grows with what is pasted.
  paste.style.height = ''; if (paste.value) paste.style.height = Math.min(210, paste.scrollHeight + 2) + 'px'
}
// A check is saved whole, so it opens again without asking anyone. One that missed some files is not compared, because they would look solved.
function remember(made, id) {
  const old = db.maps.get(id)
  if (made.whole) made.check = since(made, old?.check)
  made.answer = true; made.done = new Set(old?.done); maps.set(id, made)
  const set = slim(made); save(id, r => { r.set = set; if (made.check) r.check = made.check }, {what: `Checked: ${made.items.length} cards`, set})
}
async function answer() {
  if (!kind()) return
  const asked = {kind: kind(), text: paste.value.trim()}, turn = ++busy, done = (...said) => { tell(...said); $('go').disabled = false; $('ask').setAttribute('aria-busy', false) }
  $('go').disabled = true; $('ask').setAttribute('aria-busy', true); tell('Working. This takes a few seconds, or up to a minute for a very large repository.')
  try {
    const made = await run(paste.value, kind())
    if (turn !== busy) return
    const id = made.share || `${asked.kind}/${fingerprint(asked.text)}`
    remember(made, id); done(''); show(id)
  } catch (error) { if (turn === busy) done(error.message, true) }
}
function help(text) { paste.value = text; $('as').value = ''; plan(); answer() }
paste.addEventListener('input', plan); $('as').addEventListener('input', plan)
// Enter starts the check. In text of several lines it adds a line, and Ctrl+Enter starts.
paste.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || !paste.value.trim().includes('\n'))) { e.preventDefault(); answer() } })
$('ask').addEventListener('submit', e => { e.preventDefault(); answer() })
$('ask').addEventListener('click', e => { if (e.target.dataset.try) help(e.target.dataset.try) })
plan()
// The text is also shown, so it can be checked, and copied by hand where the browser does not allow it.
async function copy(text) {
  $('copied').value = text; $('copied').hidden = false
  try { await navigator.clipboard.writeText(text); $('next-state').textContent = 'Copied. This is the text:' }
  catch { $('copied').select(); $('next-state').textContent = 'Press Ctrl+C to copy this text:' }
}
// From the panel: the button itself says that it worked. The window with the text opens only when the browser does not allow copying.
async function take(button, text) {
  const was = button.dataset.was ||= button.textContent
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; setTimeout(() => { button.textContent = was }, 1600) }
  catch { steps(); copy(text) }
}
const here = () => address() && dataName() !== OWN ? location.origin + location.pathname + hash() : ''
$('take-list').onclick = e => take(e.target, checklist(set, T, done, here()))
$('take-link').onclick = e => take(e.target, here())
function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], {type}))
  el('a', {href: url, download: name}).click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
}
$('take-csv').onclick = () => {
  download(writeCsv(set), set.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) + '.csv', 'text/csv')
}
function steps() {
  $('step-badge').hidden = !set.score; $('step-prompt').hidden = !set.findings?.length
  $('copied').hidden = true; $('next-state').textContent = ''; $('next').showModal()
}
$('more').onclick = steps
$('prompt').onclick = () => copy(prompt(set.name, set.findings))
$('badge').onclick = () => copy(badge(set.score, location.origin + location.pathname))
$('keep').onclick = () => { $('next').close(); edit(writeTable(...maps.has(OWN) ? [maps.get(OWN)] : [], set)); if (!$('show').disabled) say('Added to your table. Press Show map to save it.') }

/* ---- your own data ---- */
const table = $('table'), say = (text, bad = false) => { $('state').textContent = text; $('state').classList.toggle('bad', bad); $('show').disabled = bad }
function check() {
  try { const m = readTable(table.value), links = m.items.reduce((sum, i) => sum + i.from.length, 0); say(`Ready: ${m.items.length} cards, ${links} links.`) }
  catch (error) { say(error.message, true) }
}
function edit(text = saved() || STARTER) { table.value = text; $('forget').hidden = !maps.has(OWN); check(); if (!$('own').open) $('own').showModal() }
const open = async file => edit(decode(await file.arrayBuffer()))
$('edit').onclick = () => edit()
table.addEventListener('input', check)
$('file').onchange = e => { if (e.target.files[0]) open(e.target.files[0]); e.target.value = '' }
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(writeTable(readTable(table.value))); $('state').textContent = 'Copied. Paste it into Excel or Google Sheets.' }
  catch { table.select(); $('state').textContent = 'Press Ctrl+C to copy the selected table.' }
}
$('forget').onclick = () => {
  if (!confirm('Delete your map from this browser? This cannot be undone.')) return
  forget(OWN); $('own').close()
}
$('own').addEventListener('close', () => { if ($('own').returnValue !== 'show') return
  $('own').returnValue = ''; const text = table.value; maps.set(OWN, own(text)); show(OWN)
  save(OWN, r => { r.text = text }, {what: `Saved your table: ${set.items.length} cards`, text})
  // Asks the browser not to clear the database when the disk is nearly full.
  navigator.storage?.persist?.().catch(() => {})
})
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() })
addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); open(f) } })

/* ---- history: what changed, going back, and a copy to take to another browser ---- */
const told = (text, bad = false) => { $('past-state').textContent = text; $('past-state').classList.toggle('bad', bad) }
const usable = r => r.set ? sound(r.set) : !!r.text
// Brings the maps on the page in line with the database.
function refresh() {
  for (const [id, m] of maps) if (m.answer || id === OWN) if (!db.maps.has(id)) maps.delete(id)
  for (const [id, r] of db.maps) { try { if (r.set && sound(r.set)) maps.set(id, {...r.set, answer: true}); else if (id === OWN && r.text) maps.set(id, own(r.text)) } catch { /* an unreadable table stays in the editor */ } }
  for (const [id, m] of maps) m.done = new Set(db.maps.get(id)?.done)
}
async function log() {
  const lines = await db.history()
  $('past-about').textContent = lines.length ? 'The last 200 changes, newest first. They are kept in this browser.' : 'Nothing has changed yet. Ticks, checks and your own table will be listed here.'
  $('log').replaceChildren(...lines.map(e => el('li', {}, el('div', {}, e.what, el('small', {textContent: `${e.name}, ${time(e.when)}`})),
    ...usable(e) ? [el('button', {type: 'button', className: 'main', textContent: 'Go back to this', onclick: () => back(e)})] : [])))
  $('drop-map').hidden = !db.maps.has(current); $('drop-all').hidden = $('save-copy').hidden = !db.maps.size
}
async function back(e) {
  try { await db.change(e.map, r => { r.name = e.name; if (e.set) r.set = e.set; else r.text = e.text }, {what: `Went back to ${time(e.when)}`, ...e.set ? {set: e.set} : {text: e.text}}) } catch { return told('This could not be saved. Free some space and try again.', true) }
  soon(); refresh(); $('past').close(); show(e.map)
}
async function forget(id) {
  const ids = id ? [id] : [...db.maps.keys()]
  try { await db.drop(id); sync.deleted(ids); soon() } catch { return told('This could not be deleted. Reload the page and try again.', true) }
  refresh(); show(maps.has(current) ? current : undefined); if ($('past').open) log()
}
$('history').onclick = async () => { told(''); await log(); $('past').showModal() }
$('again').onclick = () => again(set.share)
$('drop-map').onclick = () => { if (confirm(`Delete the saved changes of "${set.name}" and their history${sync.on() ? ', here and in your Supabase' : ''}? This cannot be undone.`)) forget(current) }
$('drop-all').onclick = () => { if (confirm('Delete all saved checks, ticks, your own table and the history from this browser' + (sync.on() ? ' and from your Supabase' : '') + '? This cannot be undone.')) forget() }
$('save-copy').onclick = async () => { download(await db.backup(), `knowledge-map-${new Date().toISOString().slice(0, 10)}.json`, 'application/json'); told('Saved to your downloads. It may hold your own data, so keep it where you keep such files.') }
$('load-copy').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return
  try { const n = await db.restore(await f.text()); soon(); refresh(); show(maps.has(current) ? current : undefined); await log(); told(n ? `Loaded ${n} ${n === 1 ? 'map' : 'maps'}.` : 'Everything in this copy is already here.') } catch (error) { told(error.message, true) }
}
// Another tab changed something: take over its ticks without moving the map.
db.onchange = () => {
  const here = db.maps.get(current); if (set.answer && !here || current === OWN && !here) { refresh(); return show() }
  const before = set; refresh(); maps.set(current, before); before.done = new Set(here?.done); done = before.done; menu(current)
  for (const box of $('steps').querySelectorAll('input')) box.checked = done.has(box.value)
  tick(); kept(); if (form.hide.checked) file()
}

/* ---- sync with the visitor's own Supabase ---- */
const linked = (text, bad = false) => { $('link-state').textContent = text; $('link-state').classList.toggle('bad', bad) }
let waiting, failed = ''
// A moment after the last change, so ten ticks are one request.
function soon() { if (sync.on()) { clearTimeout(waiting); waiting = setTimeout(exchange, 1500) } }
async function exchange() {
  clearTimeout(waiting); if (!sync.on()) return
  const was = JSON.stringify([db.maps.get(current)?.text, db.maps.get(current)?.set])
  try {
    const {in: ids} = await sync.run(); failed = ''
    if (!ids.length) return
    // Show the map again only when its cards changed. New ticks are taken over in place.
    if (ids.includes(current) && was !== JSON.stringify([db.maps.get(current)?.text, db.maps.get(current)?.set])) { refresh(); show(maps.has(current) ? current : undefined) } else db.onchange()
  } catch (error) { failed = error.message } finally { state() }
}
function state() {
  const on = sync.on(), at = sync.state()
  $('sync').textContent = failed ? 'Supabase: problem' : on ? 'Supabase: connected' : 'Connect Supabase'; $('link-on').hidden = !on; $('link-new').hidden = on
  $('link-who').textContent = on ? `Connected to ${new URL(at.url).hostname} as ${at.email}. ${at.last ? `Last synced ${time(at.last)}.` : ''}` : ''
  if ($('link').open || failed) linked(failed, !!failed)
}
const fields = $('link-form').elements
$('sync').onclick = () => { const at = sync.state(); linked(''); $('link-text').hidden = true; for (const n of ['url', 'key', 'email']) fields[n].value ||= at[n] || ''; state(); $('link').showModal() }
$('link-x').onclick = () => $('link').close()
$('link').addEventListener('close', () => { fields.password.value = '' })
$('link-sql').onclick = async () => {
  try {
    const text = await (await fetch('supabase.sql')).text(); $('link-text').value = text; $('link-text').hidden = false
    try { await navigator.clipboard.writeText(text); linked('Copied. This is the script:') } catch { $('link-text').select(); linked('Press Ctrl+C to copy the script:') }
  } catch { linked('The script could not be loaded. Check your internet and try again.', true) }
}
$('link-form').addEventListener('submit', async e => {
  e.preventDefault(); $('link-go').disabled = true; $('link-text').hidden = true; linked('Connecting.')
  try {
    await sync.connect({url: fields.url.value, key: fields.key.value, email: fields.email.value, password: fields.password.value}); fields.password.value = ''
    await exchange(); if (!failed) linked('Connected. Your maps are now in your database too.')
  } catch (error) { linked(error.message, true) } finally { $('link-go').disabled = false; kept() }
})
$('link-now').onclick = async () => { linked('Syncing.'); await exchange(); if (!failed) linked('Everything is up to date.') }
$('link-off').onclick = async () => { await sync.leave(); failed = ''; state(); kept(); linked('Disconnected. Your maps stay in this browser and in your database.') }
addEventListener('visibilitychange', () => { if (!document.hidden) exchange() })
addEventListener('online', exchange)

/* ---- start ---- */
// What to ask to repeat a check, from its address.
function again(share) {
  const [, id, project, , pull] = share.split('/'), pairs = share.match(/^compare\/(.+)/)?.[1].match(/[^/]+\/[^/]+/g)
  help(pairs ? pairs.join(' ') : `github.com/${id}${project ? '/' + project : ''}${pull ? '/pull/' + pull : ''}`)
}
// The first version kept the table and the names of problems in localStorage. Move them once.
async function move() {
  try {
    const table = localStorage.getItem('knowledge-map'), checks = JSON.parse(localStorage.getItem('knowledge-map-checks') || '{}')
    if (!db.ok || !table && !Object.keys(checks).length) return
    if (table && !db.maps.has(OWN)) await db.change(OWN, r => { r.name = 'Your map'; r.text = table }, {what: 'Moved your table to the database', text: table})
    for (const [share, check] of Object.entries(checks)) if (!db.maps.has(share)) await db.change(share, r => { r.name = share.replace(/^check\//, ''); r.check = check })
    localStorage.removeItem('knowledge-map'); localStorage.removeItem('knowledge-map-checks')
  } catch { /* the old data stays where it was */ }
}
function visit() {
  if (location.hash === GUIDE) return
  const share = location.hash.slice(1), [name, id] = share.split('/')
  // A saved check is on screen at once while a fresh one is made.
  if (name === 'check' && id || /^compare\/[^/]+\/[^/]+/.test(share)) { if (!set || maps.has(share)) show(maps.has(share) ? share : maps.has(OWN) ? OWN : undefined); return again(share) }
  if (name !== dataName() || !set) show(maps.has(name) ? name : maps.has(OWN) ? OWN : undefined)
  const n = N.find(n => n.id === id); if (n && n !== sel) { if (!n.show) reset(); pick(n) }
}
try {
  const files = await (await fetch('data/maps.json')).json()
  const sets = await Promise.all(files.map(get))
  files.forEach((f, i) => maps.set(f.replace(/\.\w+$/, ''), sets[i]))
  await move(); refresh()
  menu(); visit(); file(false)
  new ResizeObserver(() => { file(false); wire() }).observe(view)
  addEventListener('hashchange', visit); state(); exchange()
} catch (error) {
  $('none').firstElementChild.textContent = `The data could not be loaded. ${error.message}`; $('all').hidden = true; $('none').hidden = false
}
