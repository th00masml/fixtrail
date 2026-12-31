// Reads code for well-known mistakes. Works on text alone, so pasted code never leaves the browser.
const OWASP = n => `https://cheatsheetseries.owasp.org/cheatsheets/${n}_Cheat_Sheet.html`
const MDN = n => `https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/${n}`
const PY = n => `https://docs.python.org/3/${n}`

export const AREAS = ['Safety', 'Mistakes', 'Upkeep', 'Project', 'Growth']
const LANGUAGE = {js: 'js jsx ts tsx mjs cjs mts cts vue svelte', py: 'py', go: 'go', java: 'java kt scala', cs: 'cs', php: 'php', rb: 'rb', other: 'rs c h cc cpp hpp swift dart sh ex exs lua'}
const language = path => { const ext = path.split('.').pop().toLowerCase(); return Object.keys(LANGUAGE).find(l => LANGUAGE[l].split(' ').includes(ext)) }
export const isTest = path => /(^|\/)(tests?|specs?|__tests__|fixtures?|testdata)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|Tests?\.(java|cs|kt)$/i.test(path)

// Each rule: what was found, why it matters, what to do, where to read more, and a pattern per language ("any" for all).
// raw: comments count too. bare: text inside strings does not count. quiet: skipped in tests, where such lines are usually on purpose.
const RULES = [
  {area: 'Safety', found: 'A key or password in the code', why: 'Anyone who can read the code can use it. The value is not shown here.', fix: 'Move secrets out of the code', how: 'Replace the key at its provider first, then read it from an environment variable. Deleting the line is not enough, because the old value stays in the history.', read: ['OWASP: managing secrets', OWASP('Secrets_Management')], quiet: true, raw: true,
    any: /\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36}|\bxox[bp]-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b\w*(?:password|passwd|secret|api_?key|access_?token)\w*["']?\s*[:=]\s*(["'])(?![^"'\n]*(?:example|change|your|xxx|dummy|placeholder|(?<![a-z])test(?![a-z])|\*\*|[<{$ ]))[^"'\s]{8,}\1/gi},
  {area: 'Safety', found: 'A database query glued from text', why: 'Input from a user can change what the query does (SQL injection).', fix: 'Pass values as query parameters', how: 'Keep the query text fixed and hand the values over separately. Every database library supports this.', read: ['OWASP: SQL injection', OWASP('SQL_Injection_Prevention')],
    js: /\b(?:query|execute|raw)\s*\(\s*(?:`[^`]*\b(?:select|insert|update|delete)\b[^`]*\$\{|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*\+)/gi,
    py: /\bexecute(?:many)?\s*\(\s*(?:f["']{1,3}[^"']*\b(?:select|insert|update|delete)\b[^"']*\{|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*(?:%|\+|\.format))/gi,
    php: /\b(?:query|mysqli_query|DB::(?:select|insert|update|delete|statement|unprepared|raw))\s*\((?:[^;\n]*\b(?:select|insert|update|delete)\b[^;\n]*(?:\$_(?:GET|POST|REQUEST)|["']\s*\.\s*\$)|\s*"[^"\n]*\b(?:select|insert|update|delete)\b[^"\n]*\{?\$\w)|\b(?:where|orWhere|select|orderBy|having|groupBy|from)Raw\s*\((?:\s*"[^"\n]*\{?\$\w|[^;\n]*["']\s*\.\s*\$)/gi,
    // A query built on one line and run on another: [where it is built, how it is run].
    via: {
      js: [/([A-Za-z_$][\w$]*)\s*\+?=\s*(?:`[^`]*\b(?:select|insert|update|delete)\b[^`]*\$\{|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*\+)/gi, n => `\\b(?:query|execute|raw)\\s*\\(\\s*(?:${n})(?![\\w$])`],
      py: [/^[ \t]*(\w+)\s*\+?=\s*(?:f["']{1,3}[^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*\{|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*(?:%|\+|\.format))/gim, n => `\\bexecute(?:many)?\\s*\\(\\s*(?:${n})\\b`],
      php: [/(\$\w+)\s*\.?=\s*(?:"[^"\n]*\b(?:select|insert|update|delete)\b[^"\n]*\{?\$\w|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*\.\s*\$)/gi, n => `\\b(?:query|mysqli_query|DB::(?:select|insert|update|delete|statement|unprepared))\\s*\\([^;\\n]*?(?:${n})\\b`]}},
  {area: 'Safety', found: 'A system command built from text', why: 'A crafted value can run another command.', fix: 'Run commands with a list of arguments', how: 'Give the program and each argument separately, without a shell: execFile in Node, subprocess.run([...]) in Python.', read: ['OWASP: command injection', OWASP('OS_Command_Injection_Defense')],
    js: /\bexec(?:Sync)?\s*\(\s*(?:`[^`]*\$\{|["'][^"'\n]*["']\s*\+)/g, py: /\bshell\s*=\s*True\b|\bos\.system\s*\(/g},
  {area: 'Safety', found: 'Text put into the page as HTML', why: 'If the text comes from a user, it can run a script in the page (XSS).', fix: 'Insert text as text', how: 'Use textContent. If you do need HTML, clean it first with a library such as DOMPurify.', read: ['OWASP: scripts in the page', OWASP('DOM_based_XSS_Prevention')],
    js: /\.(?:inner|outer)HTML\s*\+?=(?!=|\s*DOMPurify\.sanitize\s*\(|\s*(["'`])(?:(?!\1)[^$\n])*\1\s*;?\s*$)|\bdangerouslySetInnerHTML\s*=|\bdocument\.write\s*\(/gm},
  {area: 'Safety', found: 'Text is run as code', why: 'Whoever controls the text controls the program.', fix: 'Replace running text with plain code', how: 'Use JSON.parse for data, and an object with functions for choices.', read: ['MDN: why to avoid eval', MDN('Global_Objects/eval')],
bare: true,
    js: /(?<![.\w])eval\s*\(|\bnew Function\s*\(/g},
  {area: 'Safety', found: 'Text is run as code in Python', why: 'Whoever controls the text controls the program.', fix: 'Read data without running it', how: 'Use json.loads or ast.literal_eval for data, and a dictionary of functions for choices.', read: ['Python: ast.literal_eval', PY('library/ast.html')],
bare: true,
    py: /(?<![.\w])(?:eval|exec)\s*\(/g},
  {area: 'Safety', found: 'Text is run as code in PHP', why: 'Whoever controls the text controls the program.', fix: 'Read data without running it', how: 'Use json_decode for data, and an array of functions for choices.', read: ['PHP: eval', 'https://www.php.net/manual/en/function.eval.php'], bare: true,
    php: /(?<![\w>$:])eval\s*\(|\bcreate_function\s*\(/g},
  {area: 'Safety', found: 'Certificate checks are switched off', why: 'Someone between you and the server can read and change the traffic.', fix: 'Turn certificate checks back on', how: 'For an internal server, add its certificate to the trusted ones instead of trusting everyone.', read: ['OWASP: secure connections', OWASP('Transport_Layer_Security')],
    js: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\b["'\]]*\s*=(?!=)/g, py: /\bverify\s*=\s*False\b/g, go: /InsecureSkipVerify\s*:\s*true/g},
  {area: 'Safety', found: 'Old hash function (MD5 or SHA-1)', why: 'Fine for spotting changed files, unsafe for passwords and signatures.', fix: 'Pick a hash that fits the purpose', how: 'Use Argon2id or bcrypt for passwords and SHA-256 for signatures.', read: ['OWASP: storing passwords', OWASP('Password_Storage')],
    js: /createHash\s*\(\s*["'](?:md5|sha1)["']/gi, py: /\bhashlib\.(?:md5|sha1)\s*\(/g, php: /(?<![\w>])(?:md5|sha1)\s*\((?=[^\n]*(?:pass|pwd|token|secret|sign))|(?:pass|pwd|token|secret|sign)[^\n]*?(?<![\w>])(?:md5|sha1)\s*\(/gi, java: /getInstance\s*\(\s*"(?:MD5|SHA-?1)"/gi, go: /\b(?:md5|sha1)\.(?:New|Sum)\b/g},
  {area: 'Safety', found: 'Data loaded in a way that can run code', why: 'A crafted file can take over the program when it is opened.', fix: 'Load data with a safe format', how: 'Use JSON, or yaml.safe_load. Open pickle files only when you made them yourself.', read: ['OWASP: loading objects', OWASP('Deserialization')],
    py: /\bpickle\.loads?\s*\(|\byaml\.load\s*\((?![^)\n]*Safe)/g, php: /(?<![\w>])unserialize\s*\(/g},
  {area: 'Mistakes', found: 'Errors are swallowed', why: 'When this fails, nobody finds out.', fix: 'Handle or report every error', how: 'Catch only the error you expect. Log the rest or let it go up. If ignoring it is right, say why in a comment.', read: ['MDN: try and catch', MDN('Statements/try...catch')], raw: true,
    js: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\s*\(\s*\(\s*\w*\s*\)\s*=>\s*\{\s*\}\s*\)/g, java: /\bcatch\s*\([^)]*\)\s*\{\s*\}/g, cs: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g, php: /\bcatch\s*\([^)]*\)\s*\{\s*\}/g},
  {area: 'Mistakes', found: 'Errors are swallowed in Python', why: 'When this fails, nobody finds out. A bare except even catches Ctrl+C.', fix: 'Catch only the errors you expect', how: 'Name the error, for example except FileNotFoundError, and log or raise the rest.', read: ['Python: errors', PY('tutorial/errors.html')], raw: true,
    py: /^[ \t]*except[ \t]*:|^[ \t]*except[^\n:]*:[ \t]*\n[ \t]*pass[ \t]*$/gm},
  {area: 'Mistakes', found: 'forEach does not wait for async work', why: 'The code after the loop runs before the work is done, and errors get lost.', fix: 'Wait for all the work', how: 'Use for...of with await to go one by one, or await Promise.all(list.map(...)) to run together.', read: ['MDN: Promise.all', MDN('Global_Objects/Promise/all')], js: /\.forEach\s*\(\s*async\b/g},
  {area: 'Mistakes', found: 'A list or dictionary as a default value', why: 'Python makes it once and shares it between all calls.', fix: 'Use None as the default', how: 'Create the list inside the function when the argument is None.', read: ['Python: common questions', PY('faq/programming.html')], py: /\bdef\s+\w+\s*\([^)]*=\s*(?:\[\s*\]|\{\s*\})/g},
  {area: 'Mistakes', found: 'Loose comparison (== or !=)', why: 'JavaScript converts types first, so 0 == "" is true.', fix: 'Compare with === and !==', how: 'The eqeqeq rule in ESLint finds and guards these.', read: ['MDN: strict equality', MDN('Operators/Strict_equality')], js: /\s[!=]=\s(?!\s*(?:null|undefined)\b)/g},
  {area: 'Mistakes', found: 'A debugging stop was left in', why: 'The program halts here when a debugger is open, or hangs on a server.', fix: 'Remove debugging stops', how: 'Delete the line. A linter can block it from coming back.', read: ['MDN: debugger', MDN('Statements/debugger')], js: /^\s*debugger\s*;?\s*$/gm, py: /\bbreakpoint\s*\(\s*\)|\bpdb\.set_trace\s*\(/g},
  {area: 'Upkeep', found: 'Warnings are silenced', why: 'Each one hides a spot that a tool found suspicious.', fix: 'Fix or explain silenced warnings', how: 'Remove them one at a time. Where one has to stay, add the reason next to it.', read: ['Google: what to look for in a review', 'https://google.github.io/eng-practices/review/reviewer/looking-for.html'], raw: true, js: /@ts-(?:ignore|nocheck)|eslint-disable/g, py: /#\s*(?:type:\s*ignore|noqa)/g},
  {area: 'Upkeep', found: 'Unfinished work noted in the code', why: 'Notes in code are easy to forget.', fix: 'Turn notes into issues', how: 'Open an issue for each one that still matters and delete the rest.', read: ['GitHub: tracking work', 'https://docs.github.com/en/issues/tracking-your-work-with-issues'], raw: true, any: /\b(?:TODO|FIXME|HACK)\b/g},
]
const LONG = {area: 'Upkeep', found: 'Very long files', why: 'Files over 800 lines are hard to read, test and change.', fix: 'Split long files by topic', how: 'Move one group of functions that change together into its own file, then run the tests.', read: ['Google: small changes', 'https://google.github.io/eng-practices/review/developer/small-cls.html']}

// files: [{path, text, nums?}], where nums gives the real line number of each line of text (used for changes).
export function review(files) {
  const found = new Map(), add = (rule, path, line) => found.set(rule, [...(found.get(rule) || []), {path, line}])
  for (const {path, text, nums} of files) {
    const lang = language(path) || guessLanguage(text), test = isTest(path)
    const {code, bare} = mask(text, lang)
    const starts = [0]; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
    for (const rule of RULES) {
      const pattern = rule[lang] || rule.any
      if (!pattern && !rule.via?.[lang] || test && rule.quiet) continue
      let line = 0, last = -1
      const via = rule.via?.[lang], names = via && [...new Set([...code.matchAll(via[0])].map(m => m[1].replace(/\$/g, '\\$')))]
      const hits = [...(pattern ? (rule.raw ? text : rule.bare ? bare : code).matchAll(pattern) : []), ...(names?.length ? code.matchAll(new RegExp(via[1](names.join('|')), 'g')) : [])].sort((a, b) => a.index - b.index)
      for (const hit of hits) {
        const at = hit.index + hit[0].search(/\S/)
        while (starts[line + 1] <= at) line++
        if (line !== last) add(rule, path, nums ? nums[line] : line + 1)
        last = line
      }
    }
    if (!nums && starts.length > 800) add(LONG, path, 1)
  }
  return [...found].map(([rule, places]) => ({...rule, places})).sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area))
}
// Blanks out comments (code) and also what is inside strings (bare). Positions stay the same.
export function mask(text, lang) {
  const hash = lang === 'py' || lang === 'rb' || lang === 'php' || lang === 'other', slash = lang !== 'py' && lang !== 'rb'
  const code = [...text], bare = [...text], blank = (out, from, to) => { for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ' }
  const star = slash ? new Set([...text.matchAll(/^[ \t]*\*.*$/gm)].map(m => m.index)) : new Set()
  for (let i = 0; i < text.length;) {
    const c = text[i], two = text.slice(i, i + 2)
    if (star.has(i)) { const end = text.indexOf('\n', i), to = end < 0 ? text.length : end; blank(code, i, to); blank(bare, i, to); i = to; continue }
    if (slash && two === '/*') { const end = text.indexOf('*/', i + 2), to = end < 0 ? text.length : end + 2; blank(code, i, to); blank(bare, i, to); i = to }
    else if (slash && two === '//' && text[i - 1] !== ':' || hash && c === '#' && (lang !== 'php' || text[i + 1] !== '[')) { const end = text.indexOf('\n', i), to = end < 0 ? text.length : end; blank(code, i, to); blank(bare, i, to); i = to }
    else if (c === '"' || c === "'" || c === '`') {
      const triple = (lang === 'py') && text.startsWith(c.repeat(3), i) ? c.repeat(3) : '', quote = triple || c, long = triple || c === '`'
      let j = i + quote.length
      while (j < text.length && !text.startsWith(quote, j) && (long || text[j] !== '\n')) j += text[j] === '\\' ? 2 : 1
      blank(bare, i + quote.length, Math.min(j, text.length)); i = Math.min(j + quote.length, text.length)
    } else i++
  }
  return {code: code.join(''), bare: bare.join('')}
}
function guessLanguage(text) {
  if (/<\?php/.test(text) || /\$\w+\s*->\s*\w+|\b[A-Z]\w*::\w+\s*\(|(?:^|[\s(;])\$[a-z_]\w*\s*=[^=>]|\$_(?:GET|POST|REQUEST|SERVER|COOKIE)\b/m.test(text) && !/=>\s*[{(]|\bconst |\blet |\bfunction\s*\*?\s*\w*\s*\([^)$]*\)\s*\{[^$]*$/.test(text)) return 'php'
  if (/^package \w+$/m.test(text)) return 'go'
  if (/^\s*(?:def |class |if |for |while |try|except|with |elif |else)[^{;\n]*:\s*(?:#.*)?$/m.test(text) || /^(?:from \S+ )?import [\w., ]+$/m.test(text)) return 'py'
  if (/\bpublic (?:static |final )*(?:class|void)\b/.test(text)) return /\busing System\b/.test(text) ? 'cs' : 'java'
  return 'js'
}

// The added lines of one file's patch, with their line numbers.
export function added(patch) {
  const text = [], nums = []; let n = 0
  for (const line of patch.split('\n')) {
    const hunk = /^@@ -\S+ \+(\d+)/.exec(line)
    if (hunk) n = +hunk[1]
    else if (line.startsWith('+') && !line.startsWith('+++ ')) { text.push(line.slice(1)); nums.push(n++) }
    else if (!line.startsWith('-') && !line.startsWith('\\')) n++
  }
  return {text: text.join('\n'), nums}
}
// Pasted text: a whole diff, or the code itself.
export function pasted(text) {
  text = text.replace(/\r\n?/g, '\n')
  if (!/^@@ -\d/m.test(text)) return [{path: 'Pasted code', text}]
  return text.split(/^(?=diff --git |--- (?:a\/|\/dev\/null))/m).filter(p => /^@@ /m.test(p)).map(p => ({path: /^\+\+\+ (?:b\/)?(\S+)/m.exec(p)?.[1] || 'Pasted change', ...added(p.slice(p.search(/^@@ /m)))}))
}

// Picks the code worth reading: written by people, not tests. Takes turns between files that guard the door
// (login, API, payments) and the largest ones, because a hole is often in a small controller.
const DOOR = /(^|[\/._-])(auth|login|logout|session|token|passw|api|routes?|controllers?|payments?|checkout|billing|webhooks?|admin|upload|middleware)/i
export const sources = tree => tree.filter(f => f.type === 'blob' && f.size < 2e5 && language(f.path) && !isTest(f.path) && !/(^|\/)(node_modules|vendor|third_party|dist|build|out|docs?|examples?|\.\w+)\/|\.min\.|\.d\.ts$|[._]pb[._]|generated/i.test(f.path)).sort((a, b) => b.size - a.size)
  .reduce(([door, rest], f) => (DOOR.test(f.path) ? door : rest).push(f) && [door, rest], [[], []])
  .reduce((door, rest) => Array.from({length: door.length + rest.length}, (_, i) => i < 2 * Math.min(door.length, rest.length) ? (i % 2 ? rest : door)[i >> 1] : (door.length > rest.length ? door : rest)[i - Math.min(door.length, rest.length)]))

// What a repository should have around its code. A check gives undefined when it does not apply.
export function project({repo, tree, pkg, now = Date.now()}) {
  const files = tree.filter(f => f.type === 'blob'), has = p => files.find(f => p.test(f.path)), all = p => files.filter(f => p.test(f.path)).map(f => ({path: f.path}))
  const code = files.some(f => language(f.path)), readme = has(/^(docs\/|\.github\/)?readme(\.\w+)?$/i), GH = 'https://docs.github.com/en/'
  const settings = GH + 'repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/'
  const some = places => places.length ? places : false
  const checks = [
    [some(all(/(^|\/)\.env$|(^|\/)id_(rsa|ed25519)$|\.(p12|pfx)$/).filter(f => !isTest(f.path))), {area: 'Safety', found: 'A file that usually holds secrets', why: 'Files like .env or a private key should not be in a repository.', fix: 'Remove secret files and replace the keys', how: 'Check what is inside. If it is real, replace the keys at the provider first, then clean the history.', read: ['GitHub: removing sensitive data', GH + 'authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository']}],
    [!readme, {found: 'No README', why: 'Visitors cannot tell what this is or how to start.', fix: 'Write a short README', how: 'What it does, how to start it, one example. A screen is enough.', read: ['Make a README', 'https://www.makeareadme.com']}],
    [readme && readme.size < 400, {found: 'The README is very short', why: 'It is under 400 characters, so it probably misses how to start.', fix: 'Extend the README', how: 'Add how to install, how to run and one example.', read: ['Make a README', 'https://www.makeareadme.com']}],
    [!repo.license && !has(/(^|\/)(licen[sc]e|copying|unlicense)/i), {found: 'No licence', why: 'Without one, nobody else has permission to use or change the code.', fix: 'Choose a licence', how: 'MIT is short and lets people do almost anything. The choice is up to the owner.', read: ['choosealicense.com', 'https://choosealicense.com']}],
    [code ? !files.some(f => isTest(f.path) || /_test\.go$/.test(f.path)) : undefined, {area: 'Mistakes', found: 'No tests found', why: 'Each change can break something without anyone noticing.', fix: 'Add tests for the most important path', how: 'Start with one test of the thing users do most, then add one for every bug you fix.', read: ['Fowler: the test pyramid', 'https://martinfowler.com/bliki/TestPyramid.html']}],
    [code ? !has(/^(\.github\/workflows\/|\.gitlab-ci|\.circleci\/|azure-pipelines|Jenkinsfile|\.travis|\.buildkite\/|bitbucket-pipelines)/) : undefined, {found: 'No automatic checks', why: 'Tests help only when somebody remembers to run them.', fix: 'Run the tests on every push', how: 'GitHub Actions has a ready template for most languages.', read: ['GitHub: build and test', GH + 'actions/automating-builds-and-tests']}],
    [code ? !has(/(^|\/)\.gitignore$/) : undefined, {area: 'Upkeep', found: 'No .gitignore', why: 'Temporary and private files are easy to commit by accident.', fix: 'Add a .gitignore', how: 'Copy the one for your language.', read: ['GitHub: ready .gitignore files', 'https://github.com/github/gitignore']}],
    [some(all(/(^|\/)(node_modules|__pycache__|\.venv)\/|(^|\/)\.DS_Store$/)), {area: 'Upkeep', found: 'Generated files are committed', why: 'They make the repository large and changes hard to read.', fix: 'Stop tracking generated files', how: 'Add them to .gitignore, then run git rm -r --cached on the folder.', read: ['GitHub: ready .gitignore files', 'https://github.com/github/gitignore']}],
    [some(files.filter(f => f.size > 5e6).map(f => ({path: f.path}))), {area: 'Upkeep', found: 'Files over 5 MB', why: 'Everyone who copies the repository downloads them, including old versions.', fix: 'Keep large files elsewhere', how: 'Attach them to a release or use Git LFS.', read: ['Git LFS', 'https://git-lfs.com']}],
    [pkg?.private && pkg.dependencies ? !has(/(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$/) : undefined, {area: 'Upkeep', found: 'No lock file', why: 'Each install can bring other versions, so it may work for you and fail elsewhere.', fix: 'Commit the lock file', how: 'Run npm install and commit package-lock.json.', read: ['npm: package-lock.json', 'https://docs.npmjs.com/cli/configuring-npm/package-lock-json']}],
    [!repo.description || !repo.topics?.length, {area: 'Growth', found: 'Hard to find on GitHub', why: 'The description or the topics are missing, and search relies on them.', fix: 'Add a description and topics', how: 'One sentence and three to six topics, set in the About box of the repository.', read: ['GitHub: topics', settings + 'classifying-your-repository-with-topics']}],
    [repo.stargazers_count >= 100 ? !has(/(^|\/)contributing(\.\w+)?$/i) : undefined, {area: 'Growth', found: 'No guide for contributors', why: 'People who want to help do not know how.', fix: 'Say how to help', how: 'How to run it, how to test it, and what kind of change is welcome.', read: ['GitHub: contributor guide', GH + 'communities/setting-up-your-project-for-healthy-contributions/setting-guidelines-for-repository-contributors']}],
    [repo.archived ? undefined : now - new Date(repo.pushed_at) > 365 * 864e5, {found: 'No changes for over a year', why: `The last change was on ${String(repo.pushed_at).slice(0, 10)}.`, fix: 'Say whether it is still looked after', how: 'Write one line in the README, or archive the repository if it is finished.', read: ['GitHub: about READMEs', settings + 'about-readmes']}],
  ].filter(([bad]) => bad !== undefined)
  return {total: checks.length, ok: checks.filter(([bad]) => bad === false).map(([, c]) => c.found), found: checks.filter(([bad]) => bad).map(([bad, c]) => ({area: 'Project', ...c, places: bad === true ? [] : bad}))}
}

// Works out what was pasted: an account, a repository, a change, an error, code, or words to search for.
const repoAt = text => /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+)(?:\/pull\/(\d+))?\S*$/i.exec(text) || /^([\w-]+)\/([\w.-]+)$/.exec(text)
export function guess(text) {
  text = text.trim()
  const at = repoAt(text), several = text.split(/\s*,\s*|\s+(?:vs\.?\s+|and\s+|or\s+)?/i).map(repoAt)
  if (several.length > 1 && several.every(r => r && !r[3])) return {kind: 'compare', repos: several.map(r => ({owner: r[1], name: r[2].replace(/\.git$/, '')}))}
  if (at) return {kind: 'repo', owner: at[1], name: at[2].replace(/\.git$/, ''), pull: at[3]}
  const user = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|@)([\w-]+)\/?(?:\?\S*)?$/i.exec(text)
  if (user) return {kind: 'user', user: user[1]}
  if (!text) return {kind: ''}
  if (/^@@ -\d/m.test(text)) return {kind: 'code'}
  if (/^\s+at .+[:(]|^Traceback \(most recent|^\s+File ".+", line \d+|^panic: /m.test(text)) return {kind: 'error'}
  const lines = text.split('\n').filter(l => l.trim()), codelike = lines.filter(l => /[;{}]\s*$|=>|^\s*(?:def|class|import|from|const|let|var|function|return|if|for|while|try|except|public|private|func|package)\b.*[(:={.;]|^\s*\w[\w.]*\s*=\s*\S|^\s*[\w.]+\(.*\)$|^\s*\$\w+\s*=|(?:::|->)\w+\(/.test(l))
  if (codelike.length >= lines.length / 2 && (lines.length > 1 || /[;{}]\s*$|=>|^\s*(?:const|let|var|def|function|import|return)\b.*[=(]|\$\w+\s*=|(?:::|->|\.)\w+\(.*\)\s*$|^\s*\w+\(.*\)\s*$/.test(text))) return {kind: 'code'}
  if (/error|exception|\bfail(?:ed|ure)?\b|\bcannot\b|can't|\bundefined\b|\bfatal\b|denied|not found|refused|timed? ?out|unexpected|unable to|segmentation|\bE[A-Z]{4,}\b/i.test(text)) return {kind: 'error'}
  return {kind: 'find'}
}

// Keeps the telling part of an error and drops what is only yours: paths, addresses, names, keys.
export function searchable(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean), telling = /^(?:[\w.]*(?:Error|Exception|Warning)\b|panic:|fatal)|\berror\b/i
  const line = (/^Traceback/m.test(text) ? lines.findLast(l => telling.test(l)) : lines.find(l => telling.test(l))) || lines[0] || ''
  return line.replace(/^\W*(?:\d{4}-\d\d-\d\d[T ]?[\d:.,Z]*\W*)?/, '').replace(/uncaught (?:\(in promise\))?/i, '')
    .replace(/\b\w+:\/\/\S+|\S+@\S+\.\w+|[A-Za-z]:\\[^\s'")]+|(?:~|\.{1,2})?(?:\/[\w.@-]+){2,}\/?/g, ' ')
    .replace(/\b0x[\da-f]+\b|\b[\da-f]{8}-[\da-f-]{27}\b|\b(?=\w*\d)(?=\w*[a-z])\w{20,}\b|:\d+:\d+\b|\(?line \d+\)?/gi, ' ')
    .replace(/[^\p{L}\p{N}_.:#+-]+/gu, ' ').replace(/(?:^|\s)[.:-]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)
}
