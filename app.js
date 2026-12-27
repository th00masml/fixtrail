// One set of items, three ways to file it. Changing a control only changes where each card belongs;
// the cards then travel to their new place, so the reader can follow what moved.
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

const EXAMPLES = ['product', 'shop', 'course']
const form = $('controls'), dataName = () => form.example.value
let set, N = [], L = []

/* ---- data: any file in data/ with the same shape works ---- */
async function load(name) {
  const answer = await fetch(`data/${name}.json`)
  if (!answer.ok) throw new Error(`data/${name}.json: ${answer.status}`)
  set = await answer.json()
  $('about').textContent = set.about
  $('edges').replaceChildren(); $('cards').replaceChildren()
  const last = set.kinds.length - 1
  $('kinds').replaceChildren(...set.kinds.slice(0, last).map((k, i) => el('label', {className: 'k' + i}, el('input', {type: 'checkbox', name: 'keep', value: i, checked: true}), k.name.toLowerCase())))
  N = set.items.map(item => ({...item, end: item.kind === last, u: 0, x: 0, y: 0, w: item.kind === last ? 196 : 162, h: item.kind === last ? 52 : 44}))
  const at = new Map(N.map(n => [n.id, n]))
  L = N.flatMap(b => b.from.map(id => ({a: at.get(id), b})))
  for (const l of L) { l.a.u++; l.b.u++; l.el = $('edges').appendChild(svg()) }
  for (const n of N) {
    n.find = `${n.name} ${n.text} ${set.kinds[n.kind].name}`.toLowerCase()
    n.el = $('cards').appendChild(el('button', {type: 'button', className: `card k${n.kind}${n.end ? ' end' : ''}`}, el('span', {textContent: n.name}), el('small', {textContent: n.u})))
    n.el.setAttribute('aria-label', `${n.name}, ${set.kinds[n.kind].name}, ${n.u} links`)
    n.el.onclick = () => { if (!moved) pick(n) }
  }
}

const view = $('view'), phone = matchMedia('(max-width:820px)'), still = matchMedia('(prefers-reduced-motion:reduce)')
let cam = {x: 0, y: 0, k: 1}, size = {w: 1, h: 1}, sel = null, moved = false, frame = 0

/* ---- filing: which group, which column, which order ---- */
const FILE = {
  area: () => set.areas.map((a, i) => ({...a, has: n => n.area === i})),
  kind: () => set.kinds.map((k, i) => ({...k, has: n => n.kind === i})),
  links: () => [['1 link', 'Specific to one job', 1, 1], ['2 links', 'Starting to connect', 2, 2], ['3 links', 'Hard to do without', 3, 3], ['4 links or more', 'What everything rests on', 4, 1e9]]
    .map(([name, about, lo, hi]) => ({name, about, has: n => !n.end && n.u >= lo && n.u <= hi}))
    .concat({...set.kinds.at(-1), has: n => n.end}),
}

function columns(items, by) {
  if (by === 'area') {
    const step = n => phone.matches ? Math.floor(n.kind * 2 / set.kinds.length) : n.kind
    return set.kinds.map((_, s) => items.filter(n => step(n) === s)).filter(c => c.length)
  }
  const rows = phone.matches ? Math.ceil(items.length / 2) : 11, out = []
  for (let i = 0; i < items.length; i += rows) out.push(items.slice(i, i + rows))
  return out
}

function file(animate = true) {
  const s = Object.fromEntries(new FormData(form)), keep = new FormData(form).getAll('keep'), words = s.q.toLowerCase().split(/\s+/).filter(Boolean)
  $('min-out').textContent = s.min
  for (const n of N) n.show = (n.end || keep.includes(String(n.kind)) && (words.length || n.u >= s.min)) && words.every(w => n.find.includes(w))
  if (sel && !sel.show) pick(null)
  const order = s.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => b.u - a.u || a.name.localeCompare(b.name)
  const groups = FILE[s.by]().map(g => {
    const items = N.filter(n => n.show && g.has(n)).sort((a, b) => (s.by === 'area' && a.kind - b.kind) || order(a, b))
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
  for (let per = 1; per <= (phone.matches ? 1 : Math.max(1, groups.length)); per++) {
    let y = 0, w = 0; const at = []
    for (let i = 0; i < groups.length; i += per) {
      const row = groups.slice(i, i + per); let x = 0
      for (const g of row) { at.push([x, y]); x += g.w + 26 }
      w = Math.max(w, x - 26); y += Math.max(...row.map(g => g.h)) + 26
    }
    const k = Math.min(box.width / w, box.height / (y - 26))
    if (!best || k > best.k) best = {k, at, w, h: y - 26}
  }
  size = best || {w: 1, h: 1}
  groups.forEach((g, i) => { [g.x, g.y] = best.at[i]; for (const n of g.items) { n.tx = g.x + n.gx; n.ty = g.y + n.gy } })
  $('frames').replaceChildren(...groups.map(g => {
    const f = el('section', {className: 'frame'}, el('h3', {textContent: g.name}), el('p', {textContent: g.about}))
    f.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px`; return f
  }))
  const shown = N.filter(n => n.show)
  $('count').textContent = `${shown.length} of ${N.length} items`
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
  for (const l of L) l.el.setAttribute('class', used.has(l) ? `on k${l.a.kind}` : '')
  $('info').hidden = !sel
  history.replaceState(null, '', '#' + dataName() + (sel ? '/' + sel.id : ''))
  if (!sel) return
  $('info').className = `node k${sel.kind}`
  $('i-t').textContent = set.kinds[sel.kind].name; $('i-n').textContent = sel.name; $('i-d').textContent = sel.text
  const list = (title, items) => items.length ? [el('h4', {textContent: title}), ...items.map(m => el('button', {type: 'button', className: 'k' + m.kind, textContent: m.name, onclick: () => { if (!m.show) reset(); pick(m) }}))] : []
  $('i-l').replaceChildren(
    ...list('Stands on', L.filter(l => l.b === sel).map(l => l.a)),
    ...list('Feeds into', L.filter(l => l.a === sel).map(l => l.b)))
  $('info').querySelector('.body').scrollTop = 0
  // If the card would sit under the panel or outside the view, move the map just far enough.
  const w = view.clientWidth - (phone.matches ? 0 : 340), h = view.clientHeight * (phone.matches ? .42 : 1), x = cam.x + sel.tx * cam.k, y = cam.y + sel.ty * cam.k
  const shift = (from, length, room) => Math.max(Math.min(0, room - 20 - from - length), 20 - from) * (from < 20 || from + length > room - 20)
  cam.x += shift(x, sel.w * cam.k, w); cam.y += shift(y, sel.h * cam.k, h); draw()
}
function reset() { form.q.value = ''; form.min.value = 1; for (const c of $('kinds').querySelectorAll('input')) c.checked = true; file() }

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
  for (const w of wires) { const a = w.node.getBoundingClientRect(), b = w.port.getBoundingClientRect(); w.el.setAttribute('d', curve(a.right + 6, a.top + a.height / 2, b.left, b.top + 5)) }
}
form.addEventListener('input', async e => {
  const w = wires.find(w => w.node.contains(e.target)); w.el.classList.add('hit'); clearTimeout(w.t); w.t = setTimeout(() => w.el.classList.remove('hit'), 900)
  if (e.target.name !== 'example') return file()
  pick(null); await load(dataName()); reset(); history.replaceState(null, '', '#' + dataName())
})
form.addEventListener('submit', e => e.preventDefault())
$('dock').addEventListener('scroll', wire)

const [name, id] = location.hash.slice(1).split('/')
if (EXAMPLES.includes(name)) form.example.value = name
await load(dataName())
new ResizeObserver(() => { file(false); wire() }).observe(view)
file(false); wire()
const linked = N.find(n => n.id === id); if (linked) pick(linked)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
