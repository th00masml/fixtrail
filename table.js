// Turns a table (pasted from a spreadsheet, typed, or a CSV file) into a map. One row is one card.
const COLUMNS = ['name', 'kind', 'area', 'stands on', 'description']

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
    const [name, kind, area, from, text] = at.map(c => row[c] || ''), key = name.toLowerCase()
    if (!name) throw new Error(`Row ${i + 1} has no name.`)
    if (byName.has(key)) throw new Error(`Rows ${byName.get(key).row} and ${i + 1} have the same name: ${name}.`)
    const item = {id: String(items.length + 1), name, kind: place(kinds, kind || 'Cards'), area: place(areas, area || 'Everything'), text, from, row: i + 1}
    items.push(item); byName.set(key, item)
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
  return {kinds, areas, items}
}

// Spreadsheets save CSV as UTF-8 or, on many Windows computers in Central Europe, as Windows-1250.
export function decode(buffer) {
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buffer) } catch { return new TextDecoder('windows-1250').decode(buffer) }
}
