// For each finding: how urgent it is, a rough guess of the effort, and where others explain or solve it.
// Every address was opened and every Stack Overflow title checked on 2026-12-28.
const SOLVED = 'Solutions', READ = 'Articles', TOOL = 'Tools that find or fix it'
const SO = (id, title) => [title, `https://stackoverflow.com/q/${id}`, SOLVED], read = (title, url) => [title, url, READ], tool = (title, url) => [title, url, TOOL]
const eslint = rule => tool(`ESLint: ${rule}`, `https://eslint.org/docs/latest/rules/${rule}`), ruff = rule => tool(`Ruff: ${rule}`, `https://docs.astral.sh/ruff/rules/${rule}`)

export const URGENCY = ['Now', 'Soon', 'Later'], EFFORT = ['Minutes', 'About an hour', 'Longer']
const BY_AREA = {Safety: 'Now', Mistakes: 'Soon'}
const LIBRARY = {
  'A key or password in the code': ['About an hour', SO(872565, 'Remove sensitive files from Git history'), read('The Twelve-Factor App: config', 'https://12factor.net/config'), tool('gitleaks', 'https://github.com/gitleaks/gitleaks'), tool('git-filter-repo', 'https://github.com/newren/git-filter-repo')],
  'A file that usually holds secrets': ['About an hour', SO(872565, 'Remove sensitive files from Git history'), SO(1274057, 'Make Git forget a file that is now ignored'), tool('gitleaks', 'https://github.com/gitleaks/gitleaks')],
  'A database query glued from text': ['About an hour', SO(15778572, 'Preventing SQL injection in Node.js'), SO(902408, 'Variables in an SQL statement in Python'), read('Bobby Tables: safe queries in many languages', 'https://bobby-tables.com'), read('OWASP: how the attack works', 'https://owasp.org/www-community/attacks/SQL_Injection'), ruff('hardcoded-sql-expression')],
  'A system command built from text': ['About an hour', SO(3172470, "Meaning of shell=True in subprocess"), read('Python: subprocess', 'https://docs.python.org/3/library/subprocess.html'), read('OWASP: how the attack works', 'https://owasp.org/www-community/attacks/Command_Injection'), ruff('subprocess-popen-with-shell-equals-true')],
  'Text put into the page as HTML': ['About an hour', SO(6234773, 'Escape HTML special characters in JavaScript'), read('web.dev: Trusted Types', 'https://web.dev/articles/trusted-types'), read('OWASP: how the attack works', 'https://owasp.org/www-community/attacks/xss/'), tool('DOMPurify', 'https://github.com/cure53/DOMPurify')],
  'Text is run as code': ['About an hour', SO(86513, 'Why is eval a bad idea in JavaScript?'), eslint('no-eval')],
  'Text is run as code in PHP': ['About an hour', read('PHP manual: eval', 'https://www.php.net/manual/en/function.eval.php')],
  'Text is run as code in Python': ['About an hour', SO(1832940, "Why is using eval a bad practice?"), ruff('suspicious-eval-usage')],
  'Certificate checks are switched off': ['About an hour', SO(61691212, 'Node.js: self signed certificate'), SO(25981703, 'Python: certificate verify failed'), ruff('request-with-no-cert-validation')],
  'Old hash function (MD5 or SHA-1)': ['About an hour', SO(401656, 'Secure hash and salt for passwords'), read('Troy Hunt: what hashing a password means', 'https://www.troyhunt.com/we-didnt-encrypt-your-password-we-hashed-it-heres-what-that-means/'), ruff('hashlib-insecure-hash-function')],
  'Data loaded in a way that can run code': ['About an hour', SO(25353753, 'Can I safely unpickle untrusted data?'), ruff('suspicious-pickle-usage')],
  'Packages with known security holes': ['About an hour', read('GitHub: updates by Dependabot', 'https://docs.github.com/en/code-security/dependabot/dependabot-version-updates/configuring-dependabot-version-updates'), tool('npm audit', 'https://docs.npmjs.com/cli/commands/npm-audit'), tool('pip-audit', 'https://github.com/pypa/pip-audit')],
  'Errors are swallowed': ['About an hour', SO(1234343, 'Why are empty catch blocks a bad idea?'), eslint('no-empty')],
  'Errors are swallowed in Python': ['About an hour', SO(54948548, 'What is wrong with a bare except?'), ruff('bare-except'), ruff('try-except-pass')],
  'forEach does not wait for async work': ['Minutes', SO(37576685, 'async/await with a forEach loop'), read('web.dev: promises', 'https://web.dev/articles/promises'), tool('typescript-eslint: no-misused-promises', 'https://typescript-eslint.io/rules/no-misused-promises')],
  'A list or dictionary as a default value': ['Minutes', SO(1132941, 'Least astonishment and the mutable default argument'), read('Python Guide: common gotchas', 'https://docs.python-guide.org/writing/gotchas/'), ruff('mutable-argument-default')],
  'Loose comparison (== or !=)': ['Minutes', SO(359494, 'Which equals operator should be used?'), eslint('eqeqeq')],
  'A debugging stop was left in': ['Minutes', eslint('no-debugger')],
  'Warnings are silenced': ['Longer', ruff('blanket-noqa')],
  'Unfinished work noted in the code': ['About an hour', eslint('no-warning-comments')],
  'Very long files': ['Longer', read('Refactoring catalogue', 'https://refactoring.com/catalog/'), read('Fowler: extract function', 'https://refactoring.com/catalog/extractFunction.html'), eslint('max-lines')],
  'No tests found': ['Longer', read('Fowler: the practical test pyramid', 'https://martinfowler.com/articles/practical-test-pyramid.html'), read('Fowler: adding tests to old code', 'https://martinfowler.com/bliki/LegacySeam.html'), tool('Node.js test runner', 'https://nodejs.org/api/test.html'), tool('pytest', 'https://docs.pytest.org/en/stable/getting-started.html')],
  'No automatic checks': ['Minutes', read('GitHub: test a Node.js project', 'https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs')],
  'No .gitignore': ['Minutes', SO(1274057, 'Make Git forget a file that is now ignored'), read('Git: how ignoring works', 'https://git-scm.com/docs/gitignore')],
  'Generated files are committed': ['Minutes', SO(1274057, 'Make Git forget a file that is now ignored')],
  'Files over 5 MB': ['About an hour', SO(2100907, 'Remove a large file from the history'), tool('git-filter-repo', 'https://github.com/newren/git-filter-repo')],
  'No lock file': ['Minutes', SO(44206782, 'Do I commit package-lock.json?')],
  'No README': ['About an hour', read('Diátaxis: four kinds of documentation', 'https://diataxis.fr'), read('Examples of good READMEs', 'https://github.com/matiassingers/awesome-readme')],
  'The README is very short': ['About an hour', read('Diátaxis: four kinds of documentation', 'https://diataxis.fr'), read('Examples of good READMEs', 'https://github.com/matiassingers/awesome-readme')],
  'No licence': ['Minutes', read('Licences compared', 'https://choosealicense.com/licenses/')],
  'Hard to find on GitHub': ['Minutes', read('Open Source Guides: finding users', 'https://opensource.guide/finding-users/')],
  'No guide for contributors': ['Minutes', read('Open Source Guides: building a community', 'https://opensource.guide/building-community/')],
  'No changes for over a year': ['Minutes'],
}
export function help(finding) {
  const [effort, ...links] = LIBRARY[finding.found] || ['About an hour']
  return {facts: {Urgency: BY_AREA[finding.area] || 'Later', Effort: effort}, links}
}
export const FACTS = [{name: 'Urgency', order: URGENCY, group: true}, {name: 'Effort', order: EFFORT, group: true}]

// What the makers of a language or tool say about an error.
const MDN = 'https://developer.mozilla.org/en-US/docs/Web/'
const MANUAL = [
  [/of (?:undefined|null)\b|(?:undefined|null) is not an object|has no properties/i, 'MDN: reading from undefined or null', MDN + 'JavaScript/Reference/Errors/Unexpected_type', 'The value before the dot is missing. Find out why it is empty at that moment: data that has not arrived yet, a wrong name, or a function that returns nothing.'],
  [/is not a function/i, 'MDN: is not a function', MDN + 'JavaScript/Reference/Errors/Not_a_function', 'The name exists but holds something else, or the import gives another shape than you expect.'],
  [/is not defined/i, 'MDN: is not defined', MDN + 'JavaScript/Reference/Errors/Not_defined', 'The name is misspelled, not imported, or used outside the block where it lives.'],
  [/unexpected (?:token|end of (?:json )?input)/i, 'MDN: unexpected token', MDN + 'JavaScript/Reference/Errors/Unexpected_token', 'The parser met a character it did not expect. When it happens while reading JSON, look at the raw answer first: it is often an HTML error page.'],
  [/maximum call stack|too much recursion/i, 'MDN: too much recursion', MDN + 'JavaScript/Reference/Errors/Too_much_recursion', 'A function keeps calling itself, directly or through another one.'],
  [/\bCORS\b|Access-Control-Allow-Origin|cross-origin/i, 'MDN: CORS errors', MDN + 'HTTP/Guides/CORS/Errors', 'The server has to allow your page. It cannot be fixed in the page itself.'],
  [/\b(?:ECONN\w+|ENOENT|EACCES|EADDRINUSE|ETIMEDOUT|EPERM|ENOTFOUND)\b/, 'Node.js: error codes', 'https://nodejs.org/api/errors.html', 'The code in capital letters comes from the operating system. The list says what each one means.'],
  [/\b(?:npm ERR|ERESOLVE|E404|EINTEGRITY)/i, 'npm: common errors', 'https://docs.npmjs.com/common-errors', 'The usual causes of failed installs, and how to solve them.'],
  [/\b(?:Key|Value|Attribute|Index|Import|ModuleNotFound|Name|ZeroDivision|FileNotFound|Unicode\w*|Indentation|Recursion|Runtime)Error\b/, 'Python: built-in exceptions', 'https://docs.python.org/3/library/exceptions.html', 'Says when Python raises each kind of error.'],
]
export const manual = text => MANUAL.filter(([p]) => p.test(text)).slice(0, 2).map(([, title, url, text]) => ({title, url, text}))

// What the project could offer next. Each idea follows from its files, or from what similar projects say about themselves.
export const DULL = /^(?:hacktoberfest\d*|awesome(?:-list)?|open-?source|library|framework|javascript|typescript|python3?|nodejs?|node-js|golang|go|java|rust|html5?|css3?|php|ruby|csharp|kotlin|swift|cpp|github|project|programming|web|app)$/
export function ideas({repo, tree, pkg, similar = []}) {
  const has = p => tree.some(f => f.type === 'blob' && p.test(f.path)), out = [], add = (title, effort, text, link) => out.push({title, effort, text, link})
  const page = has(/^(?:docs\/|public\/|src\/)?index\.html$/), shared = pkg && (pkg.main || pkg.exports || pkg.module), packaged = pkg || has(/^(?:requirements\.txt|pyproject\.toml|setup\.py|go\.mod|Cargo\.toml)$/)
  if (page && !repo.homepage) add('Show a live version', 'Minutes', 'There is a web page here, but no address in the About box. People try a project they can open. GitHub Pages hosts it for free.', ['GitHub Pages: quick start', 'https://docs.github.com/en/pages/quickstart'])
  if (page && !has(/\.webmanifest$|(^|\/)manifest\.json$/)) add('Make the page installable', 'About an hour', 'With a manifest and a saved copy it works offline and can be added to a phone screen.', ['web.dev: progressive web apps', 'https://web.dev/learn/pwa'])
  if (shared && !pkg.types && !pkg.typings && !has(/\.[cm]?ts$/)) add('Publish type definitions', 'About an hour', 'Editors can then suggest names and catch mistakes for everyone who uses the package.', ['TypeScript: types from JavaScript', 'https://www.typescriptlang.org/docs/handbook/declaration-files/dts-from-js.html'])
  if ((shared || has(/^(?:pyproject\.toml|setup\.py)$/)) && !has(/(^|\/)(?:examples?|demos?|samples?)\//i)) add('Add a folder with examples', 'About an hour', 'Three small programs that run show more than a long description.', ['Diátaxis: how-to guides', 'https://diataxis.fr'])
  if (packaged && !has(/^\.github\/dependabot\.ya?ml$|(^|\/)renovate\.json5?$|^\.renovaterc/)) add('Update packages automatically', 'Minutes', 'A robot opens a pull request when a package has a new version. With tests in place, most can be accepted at a glance.', ['GitHub: set up Dependabot', 'https://docs.github.com/en/code-security/dependabot/dependabot-version-updates/configuring-dependabot-version-updates'])
  if ((pkg?.scripts?.start || has(/^(?:app|main|server|manage)\.py$/)) && !has(/(^|\/)(?:Dockerfile|Containerfile|compose\.ya?ml|docker-compose\.ya?ml)$/)) add('Offer a container', 'About an hour', 'Others can start it with one command, without installing the right versions first.', ['Docker: a first Dockerfile', 'https://docs.docker.com/learn/content/write-your-first-dockerfile/'])
  if (packaged && !has(/(^|\/)(?:changelog|changes|history|news)(?:\.\w+)?$/i)) add('Keep a list of changes', 'Minutes', 'Users see what is new and whether an update can break something. GitHub releases also do.', ['Keep a changelog', 'https://keepachangelog.com/en/1.1.0/'])
  const own = new Set([...repo.topics || [], repo.language, ...repo.name.split(/[-_.]/)].filter(Boolean).map(t => t.toLowerCase())), count = new Map()
  for (const r of similar) for (const t of r.topics || []) if (!own.has(t) && !DULL.test(t)) count.set(t, [...(count.get(t) || []), r])
  const offers = [...count].filter(([, r]) => r.length >= Math.max(3, similar.length / 10)).sort((a, b) => b[1].length - a[1].length).slice(0, 4).map(([topic, repos]) => ({topic, repos, of: similar.length}))
  return {steps: out, offers}
}
