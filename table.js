import {column} from './sort.js'

// Turns a table (pasted from a spreadsheet, typed, or a CSV file) into a map. One row is one card.
const COLUMNS = ['name', 'kind', 'area', 'stands on', 'description', 'link']

export const STARTER = `Name, Kind, Area, Stands on, Description
Talks with customers, Sources, Service, , Ten short interviews
Support emails, Sources, Service, , Last three months
Delivery times, Sources, Shipping, , From the courier's report
People want a delivery date, Findings, Shipping, Talks with customers; Support emails, The most common question
Late parcels cause refunds, Findings, Shipping, Support emails; Delivery times, Two out of three refunds
Show the date at checkout, Decisions, Shipping, People want a delivery date; Late parcels cause refunds, Start with one courier`

// Rows of trimmed cells. The separator is a tab, semicolon or comma, whichever the first line uses most.
export function cells(text) {
  text = text.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '').replace(/\r\n?/g, '\n').replace(/^\n+/, '')
  const first = text.split('\n')[0].replace(/"[^"]*"/g, '')
  const mark = ['\t', ';', ','].reduce((a, b) => first.split(b).length > first.split(a).length ? b : a)
  const rows = [[]]; let cell = '', quoted = false
  const end = () => { rows.at(-1).push(cell.trim()); cell = '' }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++ } else quoted = false }
    else if (c === '"' && !cell.trim()) { cell = ''; quoted = true }
    else if (c === mark) end()
    else if (c === '\n') { end(); rows.push([]) }
    else cell += c
  }
  end()
  return rows
}

export function readTable(text) {
  if (text.startsWith('PK')) throw new Error('This is a spreadsheet file. Copy its cells and paste them here, or save it as CSV.')
  const rows = cells(text), head = rows[0].map(c => c.toLowerCase()), titled = head.includes('name')
  const at = COLUMNS.map((c, i) => titled ? head.indexOf(c) : i)
  const kinds = [], areas = [], items = [], byName = new Map()
  const place = (list, name) => { const i = list.findIndex(x => x.name.toLowerCase() === name.toLowerCase()); return i < 0 ? list.push({name, about: ''}) - 1 : i }
  rows.forEach((row, i) => {
    if (titled && !i || !row.some(Boolean)) return
    const [name, kind, area, from, text, link] = at.map(c => row[c] || ''), key = name.toLowerCase()
    if (!name) throw new Error(`Row ${i + 1} has no name.`)
    if (byName.has(key)) throw new Error(`Rows ${byName.get(key).row} and ${i + 1} have the same name: ${name}.`)
    const item = {id: String(items.length + 1), name, kind: place(kinds, kind || 'Cards'), area: place(areas, area || 'Everything'), text, from, row: i + 1, links: /^https?:\/\/\S+$/.test(link) ? [['Open the link', link]] : []}
    items.push(item); byName.set(key, item)
  })
  // Any other column with a heading, such as Priority or Date, becomes something to sort by.
  const facts = !titled ? [] : rows[0].map((name, c) => ({name, c})).filter(({name, c}) => name && !COLUMNS.includes(head[c]) && head.indexOf(head[c]) === c && items.some(i => rows[i.row - 1][c])).map(({name, c}) => {
    const {fact, read} = column(name, items.map(i => rows[i.row - 1][c] || ''))
    for (const i of items) { const value = read(rows[i.row - 1][c] || ''); if (value !== undefined) (i.facts ||= {})[name] = value }
    return fact
  })
  if (!items.length) throw new Error('Add at least one row below the headings.')
  for (const item of items) {
    const names = byName.has(item.from.toLowerCase()) ? [item.from] : item.from.split(/[;\n]/).map(n => n.trim()).filter(Boolean)
    item.from = [...new Set(names.map(n => {
      const other = byName.get(n.toLowerCase())
      if (!other) throw new Error(`Row ${item.row} stands on "${n}", but no row has that name. Put ; between several names.`)
      if (other === item) throw new Error(`Row ${item.row} stands on itself.`)
      return other.id
    }))]
  }
  return {kinds, areas, items, facts}
}

// The way back: maps become one table. A card that is already there is kept once.
const quoted = (c, mark) => mark.test(c) ? `"${c.replaceAll('"', '""')}"` : c
function table(sets) {
  const extra = [...new Set(sets.flatMap(s => (s.facts || []).map(f => f.name)))], rows = new Map()
  for (const {kinds, areas, items} of sets) {
    const name = new Map(items.map(i => [i.id, i.name]))
    for (const i of items) if (!rows.has(i.name.toLowerCase())) rows.set(i.name.toLowerCase(), [i.name, kinds[i.kind].name, areas[i.area].name, i.from.map(id => name.get(id)).join('; '), i.text, i.links?.[0]?.[1] || '', ...extra.map(f => String(i.facts?.[f] ?? ''))])
  }
  return [['Name', 'Kind', 'Area', 'Stands on', 'Description', 'Link', ...extra], ...rows.values()]
}
export const writeTable = (...sets) => table(sets).map(r => r.map(c => quoted(c, /[\t\n"]/)).join('\t')).join('\n')
// A file for a spreadsheet. The space keeps it from running a cell that starts like a formula; reading the file back removes it.
export const writeCsv = set => '\ufeff' + table([set]).map(r => r.map(c => quoted(/^[=+@-]/.test(c) ? ' ' + c : c, /[,\n"]/)).join(',')).join('\r\n') + '\r\n'

// Spreadsheets save CSV as UTF-8 or, on many Windows computers in Central Europe, as Windows-1250.
export function decode(buffer) {
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buffer) } catch { return new TextDecoder('windows-1250').decode(buffer) }
}
