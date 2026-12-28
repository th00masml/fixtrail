// What the panel on the left works out: the list of things to do, what is finished, and the list as text.
import {sorter} from './sort.js'

// Kinds of cards that are something to do. A map without one has no list.
const DO = /^(?:what to do|what helped|to-? ?dos?|tasks?|steps?|actions?|fix(?:es)?|solutions?|features?|exercises?)$/i

// The most urgent first, then what is quickest, then what is linked most.
export function todo(set) {
  const kind = set.kinds.findIndex(k => DO.test(k.name)), used = new Map(), ranks = (set.facts || []).filter(f => f.order).map(f => sorter(f.name, set.facts))
  for (const i of set.items) for (const id of [i.id, ...i.from]) used.set(id, (used.get(id) || 0) + (id === i.id ? i.from.length : 1))
  // sorter() breaks ties by name, so ask it with equal names: only the fact should count here.
  const by = (a, b) => ranks.reduce((sum, rank) => sum || rank({...a, name: ''}, {...b, name: ''}), 0) || used.get(b.id) - used.get(a.id) || a.id - b.id
  return set.items.filter(i => i.kind === kind).sort(by)
}

// Everything whose steps are all done: the steps, what led to them and what they lead to.
export function finished(set, steps, done) {
  const ways = [new Map(set.items.map(i => [i.id, i.from])), new Map(set.items.map(i => [i.id, []]))], open = new Set(), closed = new Set()
  for (const i of set.items) for (const id of i.from) ways[1].get(id)?.push(i.id)
  for (const s of steps) for (const way of ways) {
    const seen = new Set([s.id])
    for (const id of seen) { (done.has(s.name) ? closed : open).add(id); for (const next of way.get(id) || []) seen.add(next) }
  }
  return new Set([...closed].filter(id => !open.has(id)))
}

// The list for an issue, a pull request or notes. Names after @ would call people on GitHub, so the sign is kept apart from them.
export function checklist(set, steps, done, page = '') {
  const names = new Map(set.items.map(i => [i.id, i.name])), safe = text => text.split('\n')[0].replace(/@(?=\w)/g, '@\u200b').replace(/([[\]<>*`])/g, '\\$1')
  return `## ${safe(set.name)}\n\n${steps.map(s => [
    `- [${done.has(s.name) ? 'x' : ' '}] **${safe(s.name)}**${Object.keys(s.facts || {}).length ? ` (${Object.entries(s.facts).map(([k, v]) => `${k.toLowerCase()}: ${v}`).join(', ')})` : ''}`,
    ...s.text ? ['  ' + safe(s.text)] : [], ...s.from.length ? ['  Because of: ' + s.from.map(id => safe(names.get(id))).join('; ')] : [],
    ...(s.links || []).filter(([, url]) => /^https?:/.test(url) && url.length < 300).map(([label, url]) => `  - [${safe(label)}](${url})`)].join('\n')).join('\n')}\n${page ? `\nFrom ${page}\n` : ''}`
}
