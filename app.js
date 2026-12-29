// One set of items, three ways to file it. Changing a control only changes where each card belongs;
// the cards then travel to their new place, so the reader can follow what moved.
import {STARTER, decode, readTable, writeCsv, writeTable} from './table.js'
import {run} from './dev.js'
import {guess} from './review.js'
import {groups, shown, sorter, untangle} from './sort.js'
import {checklist, finished, todo} from './panel.js'
import {connect, mark as fingerprint, slim, sound} from './db.js'
import {connectSync} from './sync.js'
import {badge, prompt, since} from './actions.js'

const $ = id => document.getElementById(id)
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'path')
// Where a stem leaves and arrives: the middle of the ball, and the edge of the next one.
const BALL = 23, link = (a, b) => {
  const ax = a.x + BALL, ay = a.y + a.t, bx = b.x + BALL, by = b.y + b.t, ar = a.x + a.w
  if (b.x >= ar - 8) return stem([[ax, ay], [ar - 6, ay]], [ar - 6, ay], [bx - b.r - 2, by])
  // The next card stands above or below: go down along the left side.
  if (Math.abs(a.x - b.x) < 8) { const down = Math.sign(by - ay) || 1, x = ax - 17, y1 = ay + down * a.r * .5, y2 = by - down * b.r * .7; return taper(bezier([ax - a.r * .6, y1], [x - 6, y1 + down * 14], [x - 6, y2 - down * 14], [bx - b.r * .8, y2])) }
  return taper(bezier([ax, ay], [ax - 60, ay], [b.x + b.w + 40, by], [b.x + b.w - 6, by]).concat([[bx + b.r + 2, by]]))
}
const bezier = (p, q, r, s, n = 18) => Array.from({length: n + 1}, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map(d => u ** 3 * p[d] + 3 * u * u * t * q[d] + 3 * u * t * t * r[d] + t ** 3 * s[d]) })
const stem = (start, p, s) => { const k = Math.max(20, (s[0] - p[0]) * .55); return taper([...start, ...bezier(p, [p[0] + k, p[1]], [s[0] - k, s[1]], s).slice(1)]) }
// Draws a line as a shape, 6.5 wide at the start and 2 at the end.
function taper(points) {
  const last = points.length - 1, left = [], right = []
  points.forEach(([x, y], i) => {
    const [x0, y0] = points[Math.max(0, i - 1)], [x1, y1] = points[Math.min(last, i + 1)], long = Math.hypot(x1 - x0, y1 - y0) || 1, half = 3.25 - 2.25 * i / last
    const dx = -(y1 - y0) / long * half, dy = (x1 - x0) / long * half
    left.push(`${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`); right.unshift(`${(x - dx).toFixed(1)} ${(y - dy).toFixed(1)}`)
  })
  return `M${left.join('L')}L${right.join('L')}z`
}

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
  fill(form.sort, [['lines', 'fewest crossings'], ['links', 'most linked'], ['name', 'name'], ['listed', 'order added'], ...facts.map(f => ['fact:' + f.name, f.name.toLowerCase()])])
}
function load() {
  current = dataName(); set = maps.get(current)
  $('more').hidden = !set.answer; $('about').textContent = set.about; $('title').textContent = set.name
  choices(); arrange(db.maps.get(current)?.view); kept(); $('again').hidden = !set.share; $('edges').replaceChildren(); $('cards').replaceChildren()
  const last = set.kinds.length - 1, tint = i => i === last && last ? 3 : i % 3
  $('kinds').replaceChildren(...set.kinds.map((k, i) => el('label', {className: 'k' + tint(i)}, el('input', {type: 'checkbox', name: 'keep', value: i, checked: true}), k.name, el('small', {textContent: set.items.filter(n => n.kind === i).length}))))
  N = set.items.map((item, nth) => ({...item, nth, end: item.kind === last && last > 0, tint: tint(item.kind), u: 0, x: 0, y: 0, w: 0, h: 0}))
  const at = new Map(N.map(n => [n.id, n]))
  L = N.flatMap(b => b.from.map(id => ({a: at.get(id), b})))
  for (const l of L) { l.a.u++; l.b.u++; l.el = svg(); l.gap = svg(); l.el.setAttribute('class', 'k' + l.a.tint); l.gap.setAttribute('class', 'gap') }
  // Stems of one card fork from one trunk, so their gaps lie under all of them.
  for (const n of N) { const own = L.filter(l => l.a === n); $('edges').append(...own.map(l => l.gap), ...own.map(l => l.el)) }
  for (const n of N) n.leaf = !L.some(l => l.a === n)
  for (const n of N) n.r = n.end ? 13 : Math.min(19, 6 + 5 * Math.sqrt(n.u || .5))
  for (const n of N) {
    n.find = `${n.name} ${n.text} ${set.kinds[n.kind].name} ${set.areas[n.area].name} ${Object.entries(n.facts || {}).map(f => f.join(' ')).join(' ')}`.toLowerCase()
    n.el = $('cards').appendChild(el('button', {type: 'button', title: n.name, className: `card k${n.tint}${n.end ? ' end' : ''}`}, el('span', {textContent: n.name})))
    n.el.setAttribute('aria-label', `${n.name}, ${set.kinds[n.kind].name}, ${n.u} links`)
    n.el.onclick = () => { if (!moved) pick(n) }
    n.el.onpointerenter = n.el.onfocus = () => near(n, true); n.el.onpointerleave = n.el.onblur = () => near(n, false)
    n.el.onkeydown = e => walk(e, n)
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
  standout()
}
// What stands out in this map, counted from its own cards. A card named here opens with a click.
function standout() {
  const cards = n => `${n} card${n === 1 ? '' : 's'}`, best = value => N.reduce((a, n) => value(n) > (a ? value(a) : 0) ? n : a, null), out = []
  const reach = n => { const seen = new Set([n]); for (const c of seen) for (const l of L) if (l.a === c) seen.add(l.b); return seen.size - 1 }
  const say = (label, n, extra) => n && out.push(el('button', {type: 'button', title: n.name, onclick: () => { if (!n.show) reset(); if (n !== sel) pick(n) }}, el('small', {textContent: label}), el('b', {textContent: `${n.name} (${extra(n)})`})))
  const far = best(reach), hub = best(n => n.u)
  say('Leads to the most', far, n => cards(reach(n)))
  say('Most linked', hub !== far && hub, n => `${n.u} link${n.u === 1 ? '' : 's'}`)
  for (const f of (set.facts || []).filter(f => !f.order && N.some(n => n.facts?.[f.name] > 1 && typeof n.facts[f.name] === 'number')).slice(0, 1)) say(`Most ${f.name.toLowerCase()}`, best(n => +n.facts?.[f.name] || 0), n => shown(n.facts[f.name]))
  const f = (set.facts || []).find(f => f.order && T.some(t => t.facts?.[f.name])), first = f && T.filter(t => t.facts?.[f.name] === f.order[0])
  if (first?.length) out.push(el('div', {}, el('small', {textContent: `${f.name}: ${f.order[0]}`}), el('b', {textContent: `${first.filter(t => !done.has(t.name)).length} of ${first.length} left to do`})))
  $('facts').replaceChildren(...out)
}
function mark(box) {
  done[box.checked ? 'add' : 'delete'](box.value); tick()
  save(current, r => { const d = new Set(r.done); d[box.checked ? 'add' : 'delete'](box.value); r.done = [...d] }, {what: `${box.checked ? 'Done' : 'Not done'}: ${box.value}`})
}
// Shows a map from the list; every way of changing the map goes through here.
function show(name) { pick(null); menu(name); load(); folded.clear(); reset(); history.replaceState(null, '', '#' + address()) }
const address = () => set.answer ? set.share || '' : dataName()

const view = $('view'), phone = matchMedia('(max-width:820px)'), still = matchMedia('(prefers-reduced-motion:reduce)')
let cam = {x: 0, y: 0, k: 1}, size = {w: 1, h: 1}, sel = null, moved = false, held = false, frame = 0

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

const SIDE = 196, folded = new Set() // Room for the names of the rows, and the groups folded now.
function file(animate = true) {
  const s = Object.fromEntries(new FormData(form)), keep = new FormData(form).getAll('keep'), words = s.q.toLowerCase().split(/\s+/).filter(Boolean)
  const only = Object.entries(s).filter(([name, v]) => name.startsWith('only:') && v).map(([name, v]) => name === 'only:Area' ? n => String(n.area) === v : n => n.facts?.[name.slice(5)] === v), gone = s.hide ? finished(set, T, done) : new Set()
  for (const n of N) n.show = keep.includes(String(n.kind)) && words.every(w => n.find.includes(w)) && only.every(ok => ok(n)) && !gone.has(n.id)
  $('clear').hidden = !words.length && !only.length && !s.hide && keep.length === set.kinds.length
  const order = sorter(s.sort.replace(/^fact:/, ''), set.facts, !!s.flip), lanes = s.by === 'area' || s.by.startsWith('fact:'), filed = lanes && s.by !== 'area' ? groups(set.facts.find(f => 'fact:' + f.name === s.by), N) : FILE[s.by]()
  // A search looks into folded groups too.
  const shut = g => lanes && folded.has(g.name) && !words.length, all = N.filter(n => n.show).length
  const counts = filed.map(g => N.filter(n => n.show && g.has(n)).length)
  for (const g of filed) if (shut(g)) for (const n of N) if (g.has(n)) n.show = false
  if (sel && !sel.show) pick(null)
  // A card is as tall as its name needs, so no name is cut. Hidden cards have no height, so show them first.
  for (const n of N) n.el.hidden = !n.show
  const pairs = L.map(l => [l.a, l.b]), top = lanes ? 54 : 58, box = view.getBoundingClientRect()
  const groupsOf = filed.map((g, i) => {
    let items = N.filter(n => n.show && g.has(n)).sort((a, b) => (lanes && a.kind - b.kind) || (s.sort === 'lines' ? a.nth - b.nth : order(a, b)))
    if (lanes && s.sort === 'lines') items = untangle(set.kinds.map((_, k) => items.filter(n => n.kind === k)).filter(c => c.length), pairs).flatMap(c => s.flip ? c.toReversed() : c)
    return {...g, items, cols: columns(items, s.by), count: counts[i], shut: shut(g)}
  }).filter(g => g.count)
  const frame = g => {
    const {items, cols} = g, heads = []; let x = 20, h = 0
    for (const c of cols) {
      let y = top, kind
      for (const n of c) {
        // Every column says what its cards are.
        if (lanes && n.kind !== kind) { y += kind === undefined ? 0 : 8; heads.push({x, y, kind: kind = n.kind}); y += 26 }
        n.gx = x; n.gy = y; y += n.h + 6
      }
      x += Math.max(...c.map(n => n.w)) + (phone.matches ? 34 : 52); h = Math.max(h, y)
    }
    return {...g, items, heads, w: Math.max(x - (phone.matches ? 14 : 32), phone.matches ? 402 : 270), h: g.shut ? 48 : h + 10}
  }
  // The name stands on the trunk that leaves the ball; t is how far down the trunk is.
  const measure = width => {
    $('cards').style.setProperty('--card', width + 'px')
    const heights = new Map(N.filter(n => n.show).map(n => [n, n.el.firstElementChild.offsetHeight]))
    for (const [n, h] of heights) { n.w = width
      // Nothing leaves this card: its name stands beside the ball.
      if (n.leaf) { n.h = Math.max(h, 2 * n.r) + 4; n.t = n.h / 2; n.up = n.t - h / 2 - 1; continue }
      n.t = Math.max(h + 6, n.r); n.h = n.t + Math.max(n.r, 8); n.up = n.t - 6 - h
    }
  }
  const scale = (w, h) => Math.min(box.width / w, box.height / h)
  // Frames side by side: try every number of them per row.
  const tiles = () => {
    const frames = groupsOf.map(frame); let best = null
    for (let per = 1; per <= (phone.matches ? 1 : Math.max(1, frames.length)); per++) {
      let y = 0, w = 0; const at = []
      for (let i = 0; i < frames.length; i += per) {
        const row = frames.slice(i, i + per); let x = 0
        for (const g of row) { at.push([x, y]); x += g.w + 26 }
        w = Math.max(w, x - 26); y += Math.max(...row.map(g => g.h)) + 26
      }
      const k = scale(w, y - 26)
      if (!best || k > best.k) best = {k, w, h: y - 26, heads: [], frames: frames.map((g, i) => ({...g, x: at[i][0], y: at[i][1]}))}
    }
    return best
  }
  // One grid for all: kinds are the columns and are named once, areas are the rows with their names on the left.
  const grid = (width, more = 0, air = 0) => {
    const gap = (width < 200 ? 34 : 48) + more, used = set.kinds.map((_, k) => k).filter(k => groupsOf.some(g => g.items.some(n => n.kind === k))), at = k => SIDE + used.indexOf(k) * (width + gap), w = SIDE + used.length * (width + gap) - gap + 18
    let y = 27
    const frames = groupsOf.map(g => {
      let h = g.label
      for (const k of used) { let top = 12; for (const n of g.items) if (n.kind === k && n.show) { n.gx = at(k); n.gy = top; top += n.h + 6 + air } h = Math.max(h, top + 3) }
      const f = {...g, heads: [], x: 0, y, w, h, lane: true}; y += h + 10; return f
    })
    return {k: scale(w, y - 10), w, h: y - 10, frames, heads: used.map(k => ({x: at(k), y: 0, kind: k}))}
  }
  // Under the name of a row: how much there is, and how much is left to do.
  const amount = g => { const left = T.filter(t => !done.has(t.name) && g.items.some(n => n.id === t.id)).length; return `${g.count} card${g.count === 1 ? '' : 's'}${left ? `, ${left} to do` : ''}` }
  // The name of a group folds it to one line.
  const names = groupsOf.map(g => {
    const about = g.shut ? `${g.count} cards` : g.about
    return lanes ? el('button', {type: 'button', className: 'name', ariaExpanded: !g.shut, title: g.shut ? 'Show these cards' : 'Fold', onclick: () => { if (moved) return; folded.has(g.name) ? folded.delete(g.name) : folded.add(g.name); file(); [...$('frames').querySelectorAll('.name')].find(b => b.dataset.name === g.name)?.focus({preventScroll: true}) }}, el('h3', {textContent: g.name}), el('p', {textContent: about}), ...phone.matches || g.shut ? [] : [el('small', {textContent: amount(g)})])
      : el('div', {className: 'name'}, el('h3', {textContent: g.name}), el('p', {textContent: about}))
  })
  const rows = lanes && !phone.matches
  if (rows) { $('frames').replaceChildren(...names.map((name, i) => { name.dataset.name = groupsOf[i].name; return el('section', {className: 'frame lane'}, name) })); names.forEach((name, i) => { groupsOf[i].label = name.offsetHeight }) }
  // Try narrow and wide cards and take what shows the text largest.
  const widths = phone.matches ? [164] : [184, 208, 234, 262], lay = width => { measure(width); return rows ? grid(width) : tiles() }
  // In a small window the map may run on below, but never past the right edge.
  const fits = b => +(!rows || b.k >= .66 || b.w * .66 <= box.width - 28)
  let best = null, width = widths[0]
  if (groupsOf.length) { for (const w of widths) { const b = lay(w); if (!best || fits(b) > fits(best) || fits(b) === fits(best) && b.k > best.k) { best = b; width = w } } best = lay(width) }
  // Columns and rows move apart until the map fills the window.
  if (rows && best) {
    const k = Math.min(1.25, Math.max(.66, scale(best.w + 28, best.h + 28))), gaps = best.heads.length - 1, more = gaps ? Math.max(0, Math.min(320, ((box.width - 28) / k - best.w) / gaps)) : 0
    for (let air = 24; air >= 0; air -= 3) { best = grid(width, more, air); if (best.h * k <= box.height - 28) break }
  }
  const frames = best?.frames || []
  size = best || {w: 1, h: 1}
  for (const n of N) if (n.show) { n.el.style.height = n.h + 'px'; n.el.style.setProperty('--up', n.up + 'px'); n.el.style.setProperty('--t', n.t + 'px'); n.el.style.setProperty('--r', n.r + 'px') }
  for (const g of frames) for (const n of g.items) { n.tx = g.x + n.gx; n.ty = g.y + n.gy }
  const title = t => { const e = el('h4', {className: 'k' + (t.kind === set.kinds.length - 1 && t.kind ? 3 : t.kind % 3), textContent: set.kinds[t.kind].name}); e.style.cssText = `left:${t.x}px;top:${t.y}px`; return e }
  $('frames').replaceChildren(...(best?.heads || []).map(title), ...best?.heads.length ? [Object.assign(el('div', {className: 'axis'}), {style: `top:26px;width:${best.w}px`})] : [], ...frames.map((g, i) => {
    names[i].dataset.name = g.name
    const f = el('section', {className: `frame${g.lane ? ' lane' : ''}${g.shut ? ' shut' : ''}`}, names[i], ...g.heads.map(title))
    f.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px`; return f
  }))
  const shown = N.filter(n => n.show)
  $('count').textContent = shown.length === N.length ? `${N.length} cards` : `${shown.length} of ${N.length} cards`
  $('none').hidden = all > 0
  for (const l of L) l.el.style.display = l.gap.style.display = l.a.show && l.b.show ? '' : 'none'
  travel(shown, animate && !still.matches); fit()
}

function travel(shown, animate) {
  cancelAnimationFrame(frame)
  for (const n of shown) { n.fx = n.x; n.fy = n.y }
  const start = performance.now()
  const step = now => {
    const t = animate ? Math.min(1, Math.max(0, now - start) / 750) : 1, e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
    for (const n of shown) { n.x = n.fx + (n.tx - n.fx) * e; n.y = n.fy + (n.ty - n.fy) * e; n.el.style.transform = `translate(${n.x}px,${n.y}px)` }
    for (const {a, b, el, gap} of L) if (a.show && b.show) { const d = link(a, b); el.setAttribute('d', d); gap.setAttribute('d', d) }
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

// Pointing at a card brings out its own lines, before any click.
function near(n, on) { for (const l of L) if (l.a === n || l.b === n) l.el.classList.toggle('near', on) }
// Left and right follow the lines, up and down go through the column.
function walk(e, n) {
  const ways = {ArrowRight: () => L.filter(l => l.a === n).map(l => l.b), ArrowLeft: () => L.filter(l => l.b === n).map(l => l.a),
    ArrowDown: () => N.filter(o => o.tx === n.tx && o.ty > n.ty), ArrowUp: () => N.filter(o => o.tx === n.tx && o.ty < n.ty)}
  if (!ways[e.key] || e.ctrlKey || e.metaKey || e.altKey) return
  e.preventDefault()
  const to = ways[e.key]().filter(o => o.show).sort((a, b) => Math.abs(a.ty - n.ty) - Math.abs(b.ty - n.ty))[0]
  if (to) { to.el.focus({preventScroll: true}); if (to !== sel) pick(to) }
}

function pick(n) {
  if (!n && !sel) return
  sel = n === sel ? null : n
  const {on, used} = sel ? trace(sel) : {on: new Set(), used: new Set()}
  $('world').classList.toggle('pick', !!sel)
  for (const c of N) { c.el.classList.toggle('on', on.has(c)); c.el.classList.toggle('sel', c === sel); c.el.setAttribute('aria-pressed', c === sel) }
  for (const l of L) { l.el.classList.toggle('on', used.has(l)); l.gap.classList.toggle('on', used.has(l)) }
  $('info').hidden = !sel; $('hint').hidden = !!sel
  history.replaceState(null, '', '#' + address() + (sel && !set.answer ? '/' + sel.id : ''))
  if (!sel) { if (!held) { glide(); fit() } return }
  $('info').className = `node k${sel.tint}`
  $('i-t').textContent = set.kinds[sel.kind].name; $('i-n').textContent = sel.name; $('i-d').textContent = sel.text
  $('i-f').replaceChildren(...Object.entries(sel.facts || {}).flatMap(([name, value]) => [el('dt', {textContent: name}), el('dd', {textContent: shown(value)})]))
  const card = sel; act()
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
  look(phone.matches ? [sel] : [...on])
}
// Keeps the whole path in the part of the map that the panel leaves free. Text stays readable: a very long path shows only the chosen card for sure.
function look(cards) {
  glide(); if (!held) fit()
  const info = $('info'), wide = view.clientWidth, tall = view.clientHeight
  // On a wide screen the panel goes to the first corner where it covers none of these cards, so the map can stay as it is.
  if (!phone.matches) {
    const W = info.offsetWidth + 28, H = info.offsetHeight + 28, covers = c => cards.some(n => { const x = cam.x + n.tx * cam.k, y = cam.y + n.ty * cam.k; return (c.includes('left') ? x < W : x + n.w * cam.k > wide - W) && (c.includes('low') ? y + n.h * cam.k > tall - H : y < H) })
    const free = ['', 'low', 'left', 'left low'].find(c => !covers(c))
    info.classList.remove('low', 'left'); if (free) info.classList.add(...free.split(' '))
    if (free !== undefined) cards = cards.filter(n => { const x = cam.x + n.tx * cam.k, y = cam.y + n.ty * cam.k; return x < 0 || y < 0 || x + n.w * cam.k > wide || y + n.h * cam.k > tall })
    if (!cards.length) return
  }
  const w = view.clientWidth - (phone.matches ? 0 : $('info').offsetWidth + 14), h = view.clientHeight - (phone.matches ? $('info').offsetHeight : 0), pad = phone.matches ? 10 : 22
  const box = list => { const x = Math.min(...list.map(n => n.tx)), y = Math.min(...list.map(n => n.ty)); return {x, y, w: Math.max(...list.map(n => n.tx + n.w)) - x, h: Math.max(...list.map(n => n.ty + n.h)) - y} }
  const shift = (from, length, room) => from >= pad && from + length <= room - pad ? 0 : from < pad ? pad - from : Math.max(room - pad - from - length, pad - from)
  let b = box(cards); const k = Math.min(cam.k, (w - 2 * pad) / b.w, (h - 2 * pad) / b.h)
  if (k >= Math.min(cam.k, .55)) cam.k = k; else b = box([sel])
  cam.x += shift(cam.x + b.x * cam.k, b.w * cam.k, w); cam.y += shift(cam.y + b.y * cam.k, b.h * cam.k, h); draw()
}
// A card that is something to do can be ticked where it is read, and leads to the next one.
function act() {
  const card = sel, next = T.find((s, i) => i > T.findIndex(t => t.id === card.id) && !done.has(s.name)) || T.find(s => s.id !== card.id && !done.has(s.name))
  if (!T.some(s => s.id === card.id)) return $('i-a').replaceChildren()
  const was = done.has(card.name)
  $('i-a').replaceChildren(el('button', {type: 'button', className: 'main', textContent: was ? 'Mark as not done' : 'Mark as done', onclick: () => {
    mark({value: card.name, checked: !was}); for (const box of $('steps').querySelectorAll('input')) box.checked = done.has(box.value)
    act(); $('i-a').firstElementChild.focus(); if (form.hide.checked) file()
  }}), ...next ? [el('button', {type: 'button', className: 'main', textContent: 'Next to do', onclick: () => { const n = N.find(n => n.id === next.id); if (!n.show) reset(); pick(n); $('i-a').lastElementChild.focus() }})] : [])
}
function reset() { folded.clear(); form.q.value = ''; for (const c of $('kinds').querySelectorAll('input')) c.checked = true; for (const c of $('only').querySelectorAll('select')) c.value = ''; form.hide.checked = false; file() }

/* ---- camera ---- */
function draw() {
  $('world').style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`
}
// The map glides when the page moves it, and follows the hand at once when the reader does.
function glide() { view.classList.add('glide') }
function grab() { view.classList.remove('glide'); held = true }
// Fits the whole map, but not below a size that can be read: then it starts at the top left corner and can be dragged.
function fit(whole) {
  held = false
  const w = view.clientWidth, h = view.clientHeight, pad = phone.matches ? 10 : 14
  cam.k = phone.matches ? (w - 2 * pad) / size.w : Math.max(whole === true ? 0 : .66, Math.min(1.25, (w - 2 * pad) / size.w, (h - 2 * pad) / size.h))
  cam.x = Math.max(pad, (w - size.w * cam.k) / 2); cam.y = phone.matches ? pad : Math.max(pad / 2, (h - size.h * cam.k) / 2); draw()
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
  moved = true; grab(); view.classList.add('drag')
  if (two) { const r = view.getBoundingClientRect(); zoom(gap() / was, (two[0].x + two[1].x) / 2 - r.x, (two[0].y + two[1].y) / 2 - r.y) }
  cam.x += dx / fingers.size; cam.y += dy / fingers.size; draw()
})
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { fingers.delete(e.pointerId); if (!fingers.size) view.classList.remove('drag') })
view.addEventListener('wheel', e => { e.preventDefault(); grab(); const r = view.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0014), e.clientX - r.x, e.clientY - r.y) }, {passive: false})
view.addEventListener('click', e => { if (!moved && sel && !e.target.closest('.card')) pick(null) })
// Tabbing to a card outside the view must not scroll the clipped box; bring it in with the camera instead.
view.addEventListener('scroll', () => { view.scrollLeft = view.scrollTop = 0 })
$('in').onclick = () => { grab(); glide(); zoom(1.3) }; $('out').onclick = () => { grab(); glide(); zoom(1 / 1.3) }; $('fit').onclick = () => { glide(); fit(true); held = true }; $('x').onclick = () => { const n = sel; pick(null); n.el.focus({preventScroll: true}) }
addEventListener('keydown', e => { if (e.key === 'Escape' && sel) $('x').click() })

/* ---- the panel ---- */
form.addEventListener('input', e => {
  if (e.target.name === 'data') show(dataName())
  else { if (e.target.name === 'done') { mark(e.target); if (sel) act() } if (['by', 'sort', 'flip'].includes(e.target.name)) save(current, r => { r.view = {by: form.by.value, sort: form.sort.value, flip: form.flip.checked} }); if (e.target.name !== 'done' || form.hide.checked) file() }
})
// Enter in the search box opens the best match.
form.addEventListener('submit', e => { e.preventDefault(); const n = form.q.value.trim() && N.filter(n => n.show).sort((a, b) => b.name.toLowerCase().includes(form.q.value.trim().toLowerCase()) - a.name.toLowerCase().includes(form.q.value.trim().toLowerCase()) || b.u - a.u)[0]; if (n && n !== sel) pick(n) })
$('all').onclick = reset; $('clear').onclick = () => { reset(); form.q.focus() }
// Every part of the panel folds. On a phone they start folded and one is open at a time, so the map keeps its room.
const parts = [...form.querySelectorAll('fieldset')], FOLD = 'knowledge-map-folded'
function fold(part, shut) { part.classList.toggle('shut', shut); part.querySelector('legend button').setAttribute('aria-expanded', !shut) }
function folds() { let shut = innerHeight < 1000 ? ['by', 'take'] : []; try { shut = JSON.parse(localStorage.getItem(FOLD)) || shut } catch { /* as they start */ } for (const p of parts) fold(p, phone.matches || shut.includes(p.dataset.part)) }
for (const p of parts) p.querySelector('legend button').onclick = () => {
  const shut = !p.classList.contains('shut'); if (phone.matches && !shut) for (const o of parts) fold(o, true)
  fold(p, shut); if (phone.matches) return p.scrollIntoView({block: 'nearest', inline: 'nearest'})
  try { localStorage.setItem(FOLD, JSON.stringify(parts.filter(p => p.classList.contains('shut')).map(p => p.dataset.part))) } catch { /* open again next time */ }
}
phone.addEventListener('change', folds); folds()
addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input:not([type=checkbox]),textarea,select,dialog')) { e.preventDefault(); fold(form.q.closest('fieldset'), false); form.q.focus() } })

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
  grow()
}
// The box grows with what is pasted, and folds to one line once the answer is on the map.
function grow() { paste.style.height = ''; if (paste.value) paste.style.height = Math.min(210, paste.scrollHeight + 2) + 'px' }
paste.addEventListener('focus', grow)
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
    remember(made, id); done(''); paste.blur(); paste.style.height = ''; paste.scrollTop = 0; show(id)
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
const here = () => address() && dataName() !== OWN ? location.origin + location.pathname + '#' + address() : ''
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
  // Names are measured, so their font has to be there first.
  await Promise.race([Promise.all(['400 17px Barlow', '600 17px Barlow', 'italic 16px "Old Standard TT"'].map(f => document.fonts.load(f))), new Promise(ok => setTimeout(ok, 1500))]).catch(() => {})
  menu(); visit(); file(false)
  new ResizeObserver(() => { file(false); if (sel) look(phone.matches ? [sel] : [...trace(sel).on]) }).observe(view)
  addEventListener('hashchange', visit); state(); exchange()
} catch (error) {
  $('none').firstElementChild.textContent = `The data could not be loaded. ${error.message}`; $('all').hidden = true; $('none').hidden = false
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
