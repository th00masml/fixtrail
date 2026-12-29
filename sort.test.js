// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {column, groups, sorter, untangle} from './sort.js'
import {readTable, writeTable} from './table.js'

const items = [{id: '1', name: 'b', u: 1, facts: {Stars: 5, Changed: '2026-01-02', Urgency: 'Later'}}, {id: '2', name: 'a', u: 3, facts: {Stars: 40, Changed: '2025-01-02', Urgency: 'Now'}}, {id: '3', name: 'c', u: 2}]
const facts = [{name: 'Stars'}, {name: 'Changed'}, {name: 'Urgency', order: ['Now', 'Soon', 'Later'], group: true}]
const order = (by, reverse) => items.toSorted(sorter(by, facts, reverse)).map(i => i.name).join('')

test('every order, and cards without the fact stay last when reversed', () => {
  assert.deepEqual(['name', 'listed', 'links', 'Stars', 'Changed', 'Urgency'].map(by => order(by)), ['abc', 'bac', 'acb', 'abc', 'bac', 'abc'])
  assert.deepEqual(['name', 'listed', 'links', 'Stars', 'Changed', 'Urgency'].map(by => order(by, true)), ['cba', 'cab', 'bca', 'bac', 'abc', 'bac'])
})
test('cards move so that lines do not cross, and nobody is lost', () => {
  const [a, b, c, x, y, z] = 'abcxyz'
  assert.deepEqual(untangle([[a, b, c], [x, y, z]], [[a, z], [b, x], [c, y]]), [[a, b, c], [z, x, y]])
  const calm = [[a, b], [x, y]]
  assert.equal(untangle(calm, [[a, x], [b, y], [c, x]]), calm)
})
test('groups follow the order of the values and leave nobody out', () => {
  assert.deepEqual(groups(facts[2], items).map(g => [g.name, items.filter(g.has).map(i => i.name).join('')]), [['Now', 'a'], ['Soon', ''], ['Later', 'b'], ['Not given', 'c']])
})
test('columns are read as numbers, dates, ranks or words', () => {
  const read = (...v) => { const c = column('x', v); return v.map(c.read) }
  assert.deepEqual(read('1 200', '3,5', '1,234,567', '', '12%'), [1200, 3.5, 1234567, undefined, 12])
  assert.deepEqual(read('2026-01-02', ''), ['2026-01-02', undefined])
  assert.deepEqual(column('Priority', ['low', 'High', '']).fact, {name: 'Priority', group: true, order: ['High', 'low']})
  assert.deepEqual(column('Owner', ['Ann', 'Bo']).fact, {name: 'Owner', group: true})
})
test('extra columns of a table can be sorted by and survive the way back', () => {
  const set = readTable('Name,Priority,Hours\nA,Low,2\nB,High,\nC,High,10')
  assert.deepEqual(set.facts.map(f => f.name), ['Priority', 'Hours'])
  assert.deepEqual(set.items.toSorted(sorter('Hours', set.facts)).map(i => i.name), ['C', 'A', 'B'])
  assert.deepEqual(readTable(writeTable(set)).items.map(i => i.facts), set.items.map(i => i.facts))
})
