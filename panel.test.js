// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {checklist, finished, todo} from './panel.js'
import {readTable} from './table.js'
import {run} from './dev.js'

const set = {name: 'Shop', ...readTable('Name,Kind,Stands on,Priority,Link\nA,Error,,High,\nB,Error,,Low,\nSlow fix,Fix,A; B,Low,\nUrgent fix,Fix,A,High,https://x.org\nGuide,Read,Urgent fix,,')}
const steps = todo(set), names = ids => set.items.filter(i => ids.has(i.id)).map(i => i.name).join()

test('the list starts with the most urgent, and only some kinds make a list', () => {
  assert.deepEqual(steps.map(s => s.name), ['Urgent fix', 'Slow fix'])
  assert.deepEqual(todo(readTable('Name,Kind\nA,Source\nB,Table')), [])
  const review = run('eval(x);\nif (a == b) { debugger }'), list = todo(review)
  assert.equal(list[0].facts.Urgency, 'Now'); assert.equal(list.length, review.items.filter(i => i.kind === 2).length)
})
test('a card is finished only when every step around it is', () => {
  assert.equal(names(finished(set, steps, new Set())), '')
  assert.equal(names(finished(set, steps, new Set(['Urgent fix']))), 'Urgent fix,Guide')
  assert.equal(names(finished(set, steps, new Set(['Urgent fix', 'Slow fix']))), 'A,B,Slow fix,Urgent fix,Guide')
})
test('the list as text has ticks, reasons and links, and calls nobody', () => {
  const text = checklist({...set, name: '@ann <b>'}, steps, new Set(['Slow fix']), 'https://page')
  assert.match(text, /^## @\u200bann \\<b\\>\n/)
  assert.match(text, /- \[ \] \*\*Urgent fix\*\* \(priority: High\)\n  Because of: A\n  - \[Open the link\]\(https:\/\/x\.org\)|- \[ \] \*\*Urgent fix\*\*[\s\S]*https:\/\/x\.org/)
  assert.match(text, /- \[x\] \*\*Slow fix\*\*[\s\S]*Because of: A; B/); assert.match(text, /From https:\/\/page\n$/)
})
