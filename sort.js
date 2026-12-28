// Facts about a card, such as Stars or Urgency, and the ways to put cards in order by them.
// A map lists its facts: {name, order?, group?}. order names the values from first to last, group offers it for grouping too.
const RANKS = [['now', 'soon', 'later'], ['critical', 'high', 'medium', 'low'], ['must', 'should', 'could', "won't"], ['minutes', 'about an hour', 'longer']]

// Reads a column of a table as numbers, dates or words, and says how it can be used.
export function column(name, values) {
  const given = values.filter(Boolean), number = v => Number(v.replace(/[\s%]/g, '').replace(/^(-?\d{1,3})((?:,\d{3})+)$/, (_, a, b) => a + b.replaceAll(',', '')).replace(',', '.'))
  if (given.every(v => /\d/.test(v) && Number.isFinite(number(v)))) return {fact: {name}, read: v => v ? number(v) : undefined}
  if (given.every(v => /^\d{4}-\d\d-\d\d/.test(v))) return {fact: {name}, read: v => v || undefined}
  const words = [...new Set(given)], rank = RANKS.find(r => words.every(w => r.includes(w.toLowerCase())))
  return {fact: {name, group: words.length <= 8, ...rank ? {order: words.sort((a, b) => rank.indexOf(a.toLowerCase()) - rank.indexOf(b.toLowerCase()))} : {}}, read: v => v || undefined}
}

export const shown = value => typeof value === 'number' ? value.toLocaleString('en') : value

// Largest and newest first, words from A to Z, ranks from the first. Cards without the fact always come last.
export function sorter(by, facts = [], reverse = false) {
  const name = (a, b) => a.name.localeCompare(b.name), turn = reverse ? -1 : 1
  if (by === 'name') return (a, b) => turn * name(a, b)
  if (by === 'listed') return (a, b) => turn * (a.id - b.id)
  if (by === 'links') return (a, b) => turn * (b.u - a.u) || name(a, b)
  const fact = facts.find(f => f.name === by), rank = v => fact?.order?.indexOf(v) ?? -1
  return (a, b) => {
    const x = a.facts?.[by], y = b.facts?.[by]
    if (x === undefined || y === undefined) return (x === undefined) - (y === undefined) || name(a, b)
    return turn * (fact?.order ? rank(x) - rank(y) : typeof x === 'number' ? y - x : /^\d{4}-\d\d/.test(x) ? y.localeCompare(x) : x.localeCompare(y)) || name(a, b)
  }
}

// The groups a fact makes, in the order of its values.
export function groups(fact, items) {
  const of = i => i.facts?.[fact.name], values = fact.order || [...new Set(items.map(of).filter(v => v !== undefined))].sort((a, b) => a.localeCompare(b))
  return [...values.map(v => ({name: v, about: fact.name, has: i => of(i) === v})), {name: 'Not given', about: `No ${fact.name.toLowerCase()} for these`, has: i => !values.includes(of(i))}]
}
