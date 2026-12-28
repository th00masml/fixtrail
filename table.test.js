// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {STARTER, cells, decode, readTable, writeCsv, writeTable} from './table.js'

test('the starter table is a valid map', () => {
  const {kinds, areas, items} = readTable(STARTER)
  assert.deepEqual(kinds.map(k => k.name), ['Sources', 'Findings', 'Decisions'])
  assert.equal(areas.length, 2)
  assert.deepEqual(items[5].from, ['4', '5'])
})
test('cells pasted from a spreadsheet, with columns in any order', () => {
  const {items} = readTable('Stands on\tName\r\n\tA, with comma\r\nA, with comma\tB\r\n')
  assert.deepEqual(items.map(i => [i.name, i.from]), [['A, with comma', []], ['B', ['1']]])
})
test('semicolon CSV with quotes, a mark at the start and lines inside a cell', () => {
  const {items} = readTable('\uFEFFName;Kind;Area;Stands on;Description\nA;x;y;;"say ""hi""\nagain"\nB;x;y;;\nC;x;y;"A; b";\n')
  assert.equal(items[0].text, 'say "hi"\nagain')
  assert.deepEqual(items[2].from, ['1', '2'])
})
test('no headings and only names', () => {
  const {kinds, areas, items} = readTable('One\nTwo')
  assert.deepEqual([kinds.length, areas.length, items.length], [1, 1, 2])
})
test('mistakes name the row', () => {
  assert.throws(() => readTable('Name,Kind\nA,x\n\n,x'), /Row 4 has no name/)
  assert.throws(() => readTable('Name\nA\na'), /Rows 2 and 3 have the same name/)
  assert.throws(() => readTable('Name,Stands on\nA,B'), /Row 2 stands on "B"/)
  assert.throws(() => readTable('Name,Stands on\nA,A'), /stands on itself/)
  assert.throws(() => readTable('Name,Kind'), /at least one row/)
  assert.throws(() => readTable(''), /at least one row|no name/)
  assert.throws(() => readTable('PK\u0003'), /spreadsheet file/)
})
test('maps joined into one table keep links and lose nothing', () => {
  const a = readTable('Name,Kind,Stands on,Description,Link\nA,x,,"one\ntwo",https://a.org/1\nB,y,A,,javascript:alert(1)'), b = readTable('Name,Kind,Stands on\nb,z,\nC,z,b')
  const {items} = readTable(writeTable(a, b))
  assert.deepEqual(items.map(i => i.name), ['A', 'B', 'C']); assert.equal(items[0].text, 'one\ntwo')
  assert.deepEqual(items.map(i => i.links.length), [1, 0, 0]); assert.deepEqual(items[2].from, ['2'])
})
test('older Windows encoding', () => assert.equal(decode(Uint8Array.from([0xb3, 0xf3, 0x9f])), 'łóź'))
test('a quote inside a cell stays as typed', () => assert.deepEqual(cells('a "b",c'), [['a "b"', 'c']]))
test('a CSV file reads back the same and starts no formulas', () => {
  const set = readTable('Name\tKind\tStands on\tHours\n=1+1\tError\t\t2\nFix it, now\tFix\t=1+1\t3'), text = writeCsv(set), back = readTable(text)
  assert.match(text, /\r\n =1\+1,/); assert.match(text, /"Fix it, now",Fix,General?|"Fix it, now",Fix/)
  assert.deepEqual(back.items.map(i => [i.name, i.from, i.facts]), set.items.map(i => [i.name, i.from, i.facts]))
})
