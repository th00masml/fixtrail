// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {review, sources} from './review.js'

const found = (path, text) => review([{path, text}]).map(f => f.found)
const has = (path, text, part) => found(path, text).some(f => f.includes(part))

test('a query kept in a variable is still found', () => {
  assert.ok(has('a.js', 'const sql = `select * from users where id = ${id}`; db.query(sql)', 'glued'))
  assert.ok(has('a.py', 'sql = f"select * from users where id = {id}"\ncur.execute(sql)', 'glued'))
  assert.ok(has('a.php', '<?php\n$sql = "SELECT * FROM users WHERE id = $id";\n$db->query($sql);', 'glued'))
  assert.ok(!has('a.js', 'const sql = "select * from users where id = ?"; db.query(sql, [id])', 'glued'))
})

test('PHP: a variable inside the string, and Laravel raw calls', () => {
  assert.ok(has('a.php', '<?php\n$db->query("SELECT * FROM users WHERE id = $id");', 'glued'))
  assert.ok(has('a.php', '<?php\nUser::whereRaw("id = $id")->get();', 'glued'))
  assert.ok(has('a.php', '<?php\nDB::select("select * from users where id = $id");', 'glued'))
  assert.ok(!has('a.php', '<?php\nUser::whereRaw("id = ?", [$id])->get();', 'glued'))
  assert.ok(!has('a.php', '<?php\nDB::select("select * from users where id = ?", [$id]);', 'glued'))
})

test('PHP: eval is found', () => {
  assert.ok(has('a.php', '<?php\neval($_GET["x"]);', 'run as code'))
  assert.ok(!has('a.php', '<?php\n$this->eval($x);', 'run as code'))
})

test('a password that only contains the word test is still found', () => {
  assert.ok(has('a.js', 'const password = "Protest2026!x"', 'key or password'))
  assert.ok(!has('a.js', 'const password = "test12345"', 'key or password'))
  assert.ok(!has('a.js', 'const password = "my_test_value"', 'key or password'))
})

test('comments at the end of a line and strings are not code', () => {
  assert.ok(!has('a.js', 'const a = 1 // nie używaj eval(x)', 'run as code'))
  assert.ok(!has('a.js', 'const a = 1 /* eval(x) */', 'run as code'))
  assert.ok(!has('a.js', 'const hint = "do not call eval(x) here"', 'run as code'))
  assert.ok(!has('a.py', 'a = 1  # eval(x)', 'run as code'))
  assert.ok(has('a.js', 'const a = eval(x) // why', 'run as code'))
  assert.ok(has('a.js', 'const url = "http://x"; eval(y)', 'run as code'))
})

test('cleaned HTML is not reported', () => {
  assert.ok(!has('a.js', 'el.innerHTML = DOMPurify.sanitize(x)', 'as HTML'))
  assert.ok(has('a.js', 'el.innerHTML = x', 'as HTML'))
})

test('PHP: md5 as a cache key is not a safety problem', () => {
  assert.ok(!has('a.php', '<?php\n$key = md5($url);', 'Old hash'))
  assert.ok(has('a.php', '<?php\n$hash = md5($password);', 'Old hash'))
})

test('files that guard the door are read before the largest ones', () => {
  const tree = [{type: 'blob', path: 'src/big.js', size: 9000}, {type: 'blob', path: 'src/huge.js', size: 8000}, {type: 'blob', path: 'app/Http/Controllers/PaymentController.php', size: 300}, {type: 'blob', path: 'src/auth.js', size: 200}]
  const first = sources(tree).slice(0, 3).map(f => f.path)
  assert.ok(first.includes('src/auth.js') && first.includes('app/Http/Controllers/PaymentController.php'), first.join(' '))
})

test('one line of code is code, a few words are a search', async () => {
  const {guess} = await import('./review.js')
  for (const line of ['const password = "Protest2026!x"', 'const a = 1 // nie używaj eval(x)', 'User::whereRaw("id = $id")', '$key = md5($url)', 'el.innerHTML = DOMPurify.sanitize(x)', 'eval($_GET["x"])', '$db->query("SELECT * FROM users WHERE id = $id")'])
    assert.equal(guess(line).kind, 'code', line)
  for (const words of ['react hooks tutorial', 'password manager in rust', 'how to use eval safely', 'laravel whereRaw usage', 'name = value pairs in ini files'])
    assert.equal(guess(words).kind, 'find', words)
})

test('pasted PHP is read as PHP without its opening tag', () => {
  const pasted = text => review([{path: 'Pasted code', text}]).map(f => f.found)
  assert.ok(pasted('User::whereRaw("id = $id")').some(f => f.includes('glued')))
  assert.ok(pasted('$db->query("SELECT * FROM users WHERE id = $id")').some(f => f.includes('glued')))
  assert.ok(pasted('eval($_GET["x"])').some(f => f.includes('run as code')))
  assert.ok(pasted('$hash = md5($password);').some(f => f.includes('Old hash')))
  assert.deepEqual(pasted('$key = md5($url)'), [])
  // jQuery and plain JavaScript stay JavaScript
  assert.ok(pasted('const $el = $("#a"); $el.innerHTML = x').some(f => f.includes('as HTML')))
  assert.ok(pasted('el.innerHTML = x').some(f => f.includes('as HTML')))
  assert.ok(pasted('const sql = `select * from users where id = ${id}`; db.query(sql)').some(f => f.includes('glued')))
})
