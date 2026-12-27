// Asks GitHub, Stack Overflow and OSV, and lays the answer out as a map. No key and no server of our own.
import {AREAS, added, guess, pasted, project, review, searchable, sources, isTest} from './review.js'
import {ready} from './actions.js'

const READ = 24
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`, people = n => n === 1 ? '1 person' : `${n} people`, repos = n => n === 1 ? '1 repository' : `${n} repositories`
const short = (text, n) => text.length > n ? text.slice(0, n).replace(/\s+\S*$/, '') + '…' : text
const plain = html => html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(c)).replace(/&amp;/g, '&')
const tidy = markdown => markdown.replace(/<!--[\s\S]*?-->|<\/?\w+[^>\n]*>/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(?:```.*|#+ )/gm, '').replace(/\*\*|`/g, '').replace(/\n{3,}/g, '\n\n').trim()

async function ask(url, options) {
  const host = new URL(url).hostname, who = host.includes('stackexchange') ? 'Stack Overflow' : host.includes('osv') ? 'OSV' : 'GitHub'
  let answer
  const once = () => fetch(url, {signal: AbortSignal.timeout(60000), ...options})
  // A dropped connection is often gone a moment later, so try once more before giving up.
  try { answer = await once().catch(error => { if (error.name === 'TimeoutError') throw error; return once() }) } catch (error) {
    if (error.name === 'TimeoutError') throw new Error(`${who} took more than a minute. Try again, or paste only the code you want to check.`)
    throw new Error(`No connection to ${who}. Check your internet and try again.`)
  }
  if (answer.ok) return answer
  if (answer.status === 404) throw new Error('GitHub does not show this. Check the spelling. Private repositories cannot be read here, but you can paste their code.')
  if (answer.headers.get('x-ratelimit-remaining') === '0' || answer.status === 429) {
    const wait = Math.max(1, Math.ceil(((answer.headers.get('x-ratelimit-reset') || 0) * 1000 - Date.now()) / 60000))
    throw new Error(`${who} limits how much one visitor can ask. Try again in about ${plural(wait, 'minute')}.`)
  }
  throw new Error(`${who} did not answer (${answer.status}). Try again in a moment.`)
}
const json = async (url, options) => (await ask(url, options)).json()
const github = path => json('https://api.github.com/' + path)
const search = (what, q, more = '') => github(`search/${what}?q=${encodeURIComponent(q)}${more}`)
// Extra information: when it fails, the rest of the answer is still worth showing.
const extra = (promise, missing, what) => promise.catch(() => { missing.push(what); return null })

// Collects cards. The same name twice is one card with both sets of links.
function board(name, about, kinds, areas = []) {
  const set = {name, about, kinds: kinds.map(([name, about]) => ({name, about})), areas: areas.map(name => ({name, about: ''})), items: []}
  return {set, add(kind, area, title, text, from = [], more = {}) {
    title = short(title.replace(/;/g, ',').replace(/\s+/g, ' ').trim(), 90)
    let item = set.items.find(i => i.name.toLowerCase() === title.toLowerCase())
    if (!item) {
      let at = set.areas.findIndex(a => a.name === area); if (at < 0) at = set.areas.push({name: area, about: ''}) - 1
      set.items.push(item = {id: String(set.items.length + 1), name: title, kind, area: at, text, from: [], links: [], ...more})
    } else item.links = [...item.links, ...(more.links || []).filter(l => !item.links.some(k => k[1] === l[1]))]
    item.from = [...new Set([...item.from, ...from.filter(id => id !== item.id)])]
    return item.id
  }}
}
const CHECK = [['Where', 'Files and places that were read'], ['Found', 'What stands out'], ['What to do', 'One step each'], ['Where to go', 'To learn more or find help']]

// Findings become chains: where, what, the step, and the place to go.
function lay(b, findings, link, base) {
  b.set.findings = findings
  for (const f of findings) {
    const files = [...new Set(f.places.map(p => p.path))]
    const where = files.length ? files.slice(0, 3).map(path => b.add(0, f.area, path, plural(f.places.filter(p => p.path === path).length, 'place') + ' to look at here.', [], {links: link ? [['Open the file', link({path})]] : []})) : base ? [b.add(0, 'Project', base[0], base[1], [], {links: base[2]})] : []
    const spots = f.places.slice(0, 8), more = f.places.length - spots.length, label = p => p.path + (p.line ? `, line ${p.line}` : '')
    const list = spots.length ? `\n\n${link ? '' : spots.map(label).join('\n')}${more > 0 ? `${link ? '' : '\n'}And ${more} more.` : ''}`.trimEnd() : ''
    const found = b.add(1, f.area, f.found, f.why + list, where, {links: [...(f.links || []), ...(link ? spots.map(p => [label(p), link(p)]) : [])], findings: [f]})
    b.add(3, f.area, f.read[0], 'A good place to read more.', [b.add(2, f.area, f.fix, f.how, [found], {links: f.make ? [f.make] : [], findings: [f]})], {links: [['Open the page', f.read[1]]]})
  }
}
const RULES_ONLY = 'Fixed rules, not a person: check each finding yourself, and expect some to be missed.'

function checkCode(text) {
  const files = pasted(text), findings = review(files), b = board('Pasted code', '', CHECK, AREAS)
  lay(b, findings)
  if (!findings.length) b.add(1, 'Mistakes', 'Nothing found by these checks', RULES_ONLY)
  b.set.about = `${findings.length ? plural(findings.length, 'kind') + ' of problem found' : 'No known mistakes found'} in ${plural(files.reduce((n, f) => n + f.text.split('\n').length, 0), 'line')}. ${RULES_ONLY}`
  return b.set
}

async function checkPull({owner, name, pull}) {
  const [info, files] = await Promise.all([github(`repos/${owner}/${name}/pulls/${pull}`), github(`repos/${owner}/${name}/pulls/${pull}/files?per_page=100`)])
  const read = files.filter(f => f.patch).map(f => ({path: f.filename, ...added(f.patch)})), page = info.html_url + '/files'
  const findings = review(read), size = info.additions + info.deletions, eng = 'https://google.github.io/eng-practices/review/developer/'
  const code = files.filter(f => sources([{type: 'blob', size: 1, path: f.filename}]).length)
  if (size > 500) findings.push({area: 'Project', found: 'A large change', why: `${size} changed lines. Reviewers miss more in large changes.`, fix: 'Split it into smaller changes', how: 'Move renames and clean-up into their own change, so this one shows only the new behaviour.', read: ['Google: small changes', eng + 'small-cls.html'], places: []})
  if (code.length && !files.some(f => isTest(f.filename) || /_test\.go$/.test(f.filename))) findings.push({area: 'Project', found: 'Code changed without tests', why: 'No test file is part of this change.', fix: 'Add a test that fails without this change', how: 'That proves the change works and keeps it working.', read: ['Fowler: the test pyramid', 'https://martinfowler.com/bliki/TestPyramid.html'], places: []})
  if (!info.body?.trim()) findings.push({area: 'Project', found: 'No description', why: 'The reviewer has to guess the reason for the change.', fix: 'Describe what changes and why', how: 'Two sentences and a link to the issue are enough.', read: ['Google: good descriptions', eng + 'cl-descriptions.html'], places: []})
  const b = board(`Change ${pull} in ${name}`, '', CHECK, AREAS), blobs = new Map(files.map(f => [f.filename, f.blob_url]))
  lay(b, findings, p => blobs.get(p.path) + (p.line ? '#L' + p.line : ''), [short(info.title, 80), tidy(info.body || '').slice(0, 500), [['Open the change', page]]])
  if (!findings.length) b.add(1, 'Mistakes', 'Nothing found by these checks', RULES_ONLY, [], {links: [['Open the change', page]]})
  b.set.about = `Added lines read in ${read.length} of ${plural(info.changed_files, 'file')}. ${RULES_ONLY}`
  b.set.share = `check/${owner}/${name}/pull/${pull}`
  return b.set
}

// Direct dependencies with an exact version, checked against the public list of known security holes.
async function holes(lock, needs) {
  const queries = []
  if (lock) for (const name of Object.keys({...lock.packages?.['']?.dependencies, ...lock.packages?.['']?.devDependencies})) {
    const version = lock.packages['node_modules/' + name]?.version
    if (version) queries.push({package: {name, ecosystem: 'npm'}, version})
  }
  for (const [, name, version] of (needs || '').matchAll(/^([\w.-]+)(?:\[[^\]]*\])?==([\w.]+)/gm)) queries.push({package: {name, ecosystem: 'PyPI'}, version})
  if (!queries.length) return null
  const {results} = await json('https://api.osv.dev/v1/querybatch', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({queries: queries.slice(0, 500)})})
  return {checked: queries.length, bad: queries.flatMap((q, i) => results[i]?.vulns ? [{...q, count: results[i].vulns.length}] : [])}
}

const describe = r => [r.description, `${r.stargazers_count.toLocaleString('en')} stars. Last change ${r.pushed_at.slice(0, 10)}. ${r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? `Licence: ${r.license.spdx_id}.` : 'No clear licence, so ask before you reuse it.'}`].filter(Boolean).join('\n\n')
const repoCard = r => ({links: [['Open on GitHub', r.html_url]], repo: r.full_name})

// Reads one repository: its largest code files, what surrounds them, and its packages.
async function inspect(repo, limit, missing) {
  const branch = repo.default_branch, path = p => p.split('/').map(encodeURIComponent).join('/')
  const blob = p => `${repo.html_url}/blob/${path(branch)}/${path(p.path)}${p.line ? '#L' + p.line : ''}`
  const raw = async p => (await ask(`https://raw.githubusercontent.com/${repo.full_name}/${path(branch)}/${path(p)}`)).text()
  const {tree, truncated} = await github(`repos/${repo.full_name}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  const own = sources(tree), picked = own.slice(0, limit), optional = (p, read) => tree.some(f => f.path === p) ? extra(raw(p).then(read), missing, p) : null
  const [texts, pkg, lock, needs] = await Promise.all([
    Promise.all(picked.map(f => extra(raw(f.path), missing, f.path))), optional('package.json', JSON.parse), optional('package-lock.json', JSON.parse), optional('requirements.txt', String)])
  const files = picked.map((f, i) => ({path: f.path, text: texts[i]})).filter(f => f.text !== null)
  const base = project({repo, tree, pkg}), findings = [...review(files), ...base.found]
  const packages = await extra(holes(lock, needs), missing, 'known security holes')
  if (packages?.bad.length) findings.unshift({area: 'Safety', found: 'Packages with known security holes', why: `${packages.bad.length} of ${plural(packages.checked, 'direct package')}, checked by exact version, including those used only for development:\n${packages.bad.slice(0, 12).map(p => `${p.package.name} ${p.version}: ${plural(p.count, 'known hole')}`).join('\n')}`, fix: 'Update the packages with holes', how: 'Start with those that run in production. npm audit fix or pip-audit shows the safe version. Run the tests afterwards.', read: ['OSV: list of known holes', 'https://osv.dev/list'],
    places: [{path: lock ? 'package-lock.json' : 'requirements.txt'}], links: packages.bad.slice(0, 8).map(p => [p.package.name, `https://osv.dev/list?q=${encodeURIComponent(p.package.name)}&ecosystem=${p.package.ecosystem}`])})
  findings.sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area))
  for (const f of findings) f.make = ready(f.found, {repo, tree, pkg})
  return {findings, files, own, truncated, blob, total: base.total, passed: base.total - base.found.length, ok: base.ok}
}

async function checkRepo(at) {
  if (at.pull) return checkPull(at)
  const repo = await github(`repos/${at.owner}/${at.name}`), full = repo.full_name, missing = []
  if (!repo.size) throw new Error('This repository is empty.')
  const words = repo.topics?.length ? repo.topics.slice(0, 2).map(t => 'topic:' + t).join(' ') : [...keywords(repo.description || repo.name).slice(0, 3), repo.language ? `language:"${repo.language}"` : ''].join(' ')
  const [{findings, files, own, truncated, blob, total, passed}, wanted, similar] = await Promise.all([inspect(repo, READ, missing),
    repo.has_issues && repo.open_issues_count ? extra(search('issues', `repo:${full} is:issue is:open sort:reactions-+1-desc`, '&per_page=3'), missing, 'open requests') : null,
    extra(search('repositories', `${words} archived:false`, '&sort=stars&per_page=6'), missing, 'similar projects'),
  ])
  const b = board(full, '', CHECK, AREAS), home = ['Project page', describe(repo), [['Open on GitHub', repo.html_url]]]
  b.set.findings = findings
  lay(b, findings, blob, home)
  if (!findings.length) b.add(1, 'Mistakes', 'Nothing found by these checks', RULES_ONLY)
  // Where the project could go next: what its users ask for, and what others in the field have built.
  const supported = wanted?.items.filter(i => i.reactions['+1']) || []
  if (supported.length) {
    const from = b.add(0, 'Growth', 'Open requests', plural(repo.open_issues_count, 'open issue') + ', changes included.', [], {links: [['Open the list', repo.html_url + '/issues']]})
    const asks = supported.map(i => b.add(1, 'Growth', i.title, `Supported by ${people(i.reactions['+1'])}. ${plural(i.comments, 'comment')}.`, [from], {links: [['Open the request', i.html_url]]}))
    b.add(3, 'Growth', 'Most wanted requests', 'All open requests, the most supported first.', [b.add(2, 'Growth', 'Build what people ask for', 'Start with the request that has the most support, and say in it that you are working on it.', asks)], {links: [['Open the list', `${repo.html_url}/issues?q=${encodeURIComponent('is:issue is:open sort:reactions-+1-desc')}`]]})
  }
  const others = (similar?.items || []).filter(r => r.full_name !== full && r.stargazers_count >= 10).slice(0, 4)
  if (others.length) {
    const step = b.add(2, 'Growth', 'Compare with similar projects', 'Look at what they offer that this one does not, how they explain it, and what their users ask for.', [b.add(0, 'Project', ...home.slice(0, 2), [], {links: home[2]})])
    for (const r of others) b.add(3, 'Growth', r.full_name, describe(r), [step], repoCard(r))
  }
  b.set.about = `Read ${files.length} of ${plural(own.length, 'code file')}${own.length > READ ? ', the largest ones' : ''}. ${passed} of ${total} project checks passed. ${missing.length ? `Could not check: ${short(missing.join(', '), 80)}. ` : ''}${truncated ? 'The file list was too long to read whole. ' : ''}${RULES_ONLY}`
  b.set.whole = !missing.length
  b.set.score = {full, passed, total}
  b.set.share = `check/${full}`
  return b.set
}

// A whole account: every repository beside the problems it shares with the others, so one habit can fix many.
const ACCOUNT = 12, FEW = 6
async function checkUser(user) {
  const all = await github(`users/${user}/repos?per_page=100&sort=pushed`), name = all[0]?.owner.login || user
  const live = all.filter(r => !r.fork && !r.archived && r.size), picked = live.slice(0, ACCOUNT), missing = []
  if (!live.length) throw new Error(`${name} has no public repositories to check. Copies of other projects, archived and empty ones are left out.`)
  const done = await Promise.allSettled(picked.map(r => inspect(r, FEW, missing))), read = picked.flatMap((repo, i) => done[i].value ? [{repo, ...done[i].value}] : [])
  if (!read.length) throw done[0].reason
  const b = board('Account: ' + name, '', [['Repository', 'Last changed first'], ['Found', 'Shared problems are one card'], ['What to do', 'One step each']], ['Repositories', ...AREAS]), shared = new Map()
  for (const r of read) {
    const id = b.add(0, 'Repositories', r.repo.name, `${r.passed} of ${r.total} project checks passed. ${plural(r.findings.length, 'thing')} to look at.\n\n${describe(r.repo)}`, [], repoCard(r.repo))
    for (const f of r.findings) shared.set(f.found, [...(shared.get(f.found) || []), {...f, id, repo: r.repo, link: f.places.length ? r.blob(f.places[0]) : r.repo.html_url}])
  }
  for (const [found, cases] of [...shared].sort((a, b) => b[1].length - a[1].length)) {
    const [f] = cases, same = cases.every(c => c.why === f.why)
    const what = b.add(1, f.area, found, `In ${cases.length} of ${repos(read.length)}.\n\n${same ? f.why : cases.map(c => `${c.repo.name}: ${c.why}`).join('\n\n')}`, cases.map(c => c.id), {links: cases.map(c => [c.repo.name, c.link]), findings: cases})
    b.add(2, f.area, f.fix, f.how, [what], {links: [...cases.filter(c => c.make).map(c => [`${c.repo.name}: ${c.make[0]}`, c.make[1]]), [f.read[0], f.read[1]]], findings: cases})
  }
  const left = [live.length > picked.length && `${live.length - picked.length} older ones not read`, all.length > live.length && `${all.length - live.length} skipped as copies, archived or empty`].filter(Boolean)
  b.set.findings = [...shared.values()].flat()
  const stopped = done.find(d => d.reason)
  b.set.about = `${stopped ? `${repos(picked.length - read.length)} could not be read. ${stopped.reason.message} ` : ''}Read ${repos(read.length)}, up to ${FEW} files in each${left.length ? ` (${left.join(', ')})` : ''}. Click one and check it for more. ${missing.length ? `${plural(missing.length, 'file')} could not be read. ` : ''}${RULES_ONLY}`
  b.set.whole = !missing.length && !stopped
  b.set.share = 'check/' + name
  return b.set
}

// Several projects side by side. A sign they share is one card, so the cards with fewer links are the differences.
const DAY = 864e5, SHARE = /^(?:A?GPL|LGPL|MPL|EPL|EUPL|OSL|CC-BY-SA)/
async function compare(list) {
  list = [...new Map(list.map(r => [`${r.owner}/${r.name}`.toLowerCase(), r])).values()]
  if (list.length < 2 || list.length > 3) throw new Error('Paste two or three different repositories, for example expressjs/express fastify/fastify.')
  const found = await Promise.all(list.map(r => github(`repos/${r.owner}/${r.name}`))), missing = []
  const read = await Promise.all(found.map(async repo => ({repo, ...await inspect(repo, FEW, missing)})))
  const b = board(found.map(r => r.name).join(' or '), '', [['Project', 'What you compare'], ['Good sign', 'Speaks for it'], ['Warning', 'Look at it before you decide']], ['Projects', 'Looked after', 'Safe to use', 'Well kept']), count = new Map()
  const ids = new Map(read.map(r => [r, b.add(0, 'Projects', r.repo.full_name, describe(r.repo), [], repoCard(r.repo))]))
  const sign = (kind, area, title, text, which, value) => {
    const fit = read.filter(which); if (!fit.length) return
    b.add(kind, area, title, text + (value ? '\n\n' + read.map(r => `${r.repo.full_name}: ${value(r)}`).join('\n') : ''), fit.map(r => ids.get(r)))
    for (const r of fit) { const c = count.get(r) || [0, 0, 0]; c[kind]++; count.set(r, c) }
  }
  const age = r => Date.now() - new Date(r.repo.pushed_at), changed = r => r.repo.pushed_at.slice(0, 10), stars = r => r.repo.stargazers_count, most = Math.max(...read.map(stars)), licence = r => r.repo.license?.spdx_id && r.repo.license.spdx_id !== 'NOASSERTION' ? r.repo.license.spdx_id : 'not clear'
  const has = (name, r) => r.findings.some(f => f.found === name), holesIn = r => has('Packages with known security holes', r), risky = r => r.findings.filter(f => f.area === 'Safety' && f.found !== 'Packages with known security holes')
  sign(1, 'Looked after', 'Changed in the last three months', 'Somebody is working on it.', r => !r.repo.archived && age(r) < 92 * DAY, changed)
  sign(2, 'Looked after', 'No changes for over a year', 'It may be finished, or left alone. Look at how recent issues are answered.', r => !r.repo.archived && age(r) > 365 * DAY, changed)
  sign(2, 'Looked after', 'Archived', 'The owner has closed it. There will be no fixes.', r => r.repo.archived)
  sign(1, 'Looked after', 'The most stars', 'More people use it, so answers are easier to find. It does not say which is better.', r => stars(r) === most && most > 0, r => stars(r).toLocaleString('en'))
  sign(1, 'Safe to use', 'Licence with few conditions', 'You can use it in closed projects. Keep the licence text.', r => licence(r) !== 'not clear' && !SHARE.test(licence(r)), licence)
  sign(2, 'Safe to use', 'Licence that asks you to share', 'If you pass on your changes, you may have to publish them under the same licence. Read it before use in a closed project.', r => SHARE.test(licence(r)), licence)
  sign(2, 'Safe to use', 'No clear licence', 'Without one you have no permission to use the code. Ask the owner, or read the licence file yourself.', r => licence(r) === 'not clear', licence)
  sign(2, 'Safe to use', 'Packages with known security holes', 'Direct packages with an exact version, including those used only for development. Check the project for the list.', holesIn)
  sign(2, 'Safe to use', 'Risky lines in the largest files', `Found by fixed rules in up to ${FEW} files, so look at them before you judge.`, r => risky(r).length, r => risky(r).map(f => f.found).join(', ') || 'none found')
  for (const [name, good] of [['No tests found', 'Has tests'], ['No automatic checks', 'Runs checks on every change']]) {
    sign(1, 'Well kept', good, 'Mistakes are more likely to be noticed before a release.', r => r.ok.includes(name)); sign(2, 'Well kept', name, 'Ask how changes are checked.', r => has(name, r))
  }
  sign(2, 'Well kept', 'Little or no README', 'Expect to read the code to find out how it works.', r => has('No README', r) || has('The README is very short', r))
  b.set.about = `${read.map(r => { const [, good, bad] = count.get(r) || [0, 0, 0]; return `${r.repo.name}: ${plural(good, 'good sign')}, ${plural(bad, 'warning')}` }).join('. ')}. The signs do not weigh the same, so click them before you choose. ${missing.length ? `${plural(missing.length, 'file')} could not be read. ` : ''}`.trim()
  b.set.share = 'compare/' + found.map(r => r.full_name).join('/')
  return b.set
}

const COMMON = new Set('a an and are as at be by can do for from how i in is it like me my need of on or repo repository repositories project projects some something that the this to use want which with you app tool library find best good'.split(' '))
export function keywords(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}+#.-]+/gu) || [], telling = words.filter(w => !COMMON.has(w) && /[\p{L}\p{N}]/u.test(w))
  return [...new Set(telling.length ? telling : words)].map(w => w.replace(/[.-]+$/, ''))
}

async function find(text) {
  const words = keywords(text).slice(0, 6), look = q => search('repositories', q + ' archived:false', '&per_page=12')
  if (!words.length) throw new Error('Type a few words about what you need.')
  let {items} = await look(words.join(' ')), wide = false
  if (items.length < 3 && words.length > 1) { wide = true; const more = (await look(words.slice(0, 5).join(' OR '))).items; items = [...items, ...more.filter(r => !items.some(i => i.id === r.id))].slice(0, 12) }
  if (!items.length) throw new Error('No repositories found. Try fewer or more common words, in English.')
  const b = board('Repositories: ' + words.join(' '), `${wide ? 'Few projects match every word, so some match only part of them. ' : ''}Click one to see what it is, then check it before you use it.`, [['Topic', 'What the projects share'], ['Repository', 'Best matches from GitHub']], ['Topics'])
  const count = new Map(); for (const r of items) for (const t of r.topics || []) count.set(t, (count.get(t) || 0) + 1)
  const topics = new Map([...count].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => [t, b.add(0, 'Topics', t, `${n} of these projects have this topic.`, [], {links: [['See the topic on GitHub', 'https://github.com/topics/' + encodeURIComponent(t)]]})]))
  for (const r of items) b.add(1, r.language || 'Other', r.full_name, describe(r), (r.topics || []).filter(t => topics.has(t)).map(t => topics.get(t)), repoCard(r))
  return b.set
}

// The first line of an answer that says something, past the greeting.
const headline = body => { const lines = body.split('\n').map(l => l.trim()).filter(Boolean); return lines.find(l => l.length > 24 && !/^(?:hi|hey|hello|thanks|@|>)/i.test(l)) || lines[0] }
const SO = 'https://api.stackexchange.com/2.3/', BODY = '!20aKG._8Oscv*6fN57WRz'
async function solve(text) {
  const words = searchable(text), missing = []
  if (!words) throw new Error('Paste the line that says what went wrong.')
  const b = board(short(words, 45), '', [['Your error', 'The words that were searched for'], ['Same problem', 'Others who met it'], ['What helped', 'Answers that others confirmed']], ['Your error', 'Stack Overflow', 'GitHub'])
  const me = b.add(0, 'Your error', words, 'Only these words were sent. Paths, addresses and long codes were taken out.', [], {links: [['Search the web', 'https://duckduckgo.com/?q=' + encodeURIComponent(words)]]})
  const overflow = async () => {
    const {items} = await json(`${SO}search/advanced?order=desc&sort=relevance&answers=1&site=stackoverflow&pagesize=30&q=${encodeURIComponent(words)}`)
    const best = items.sort((a, b) => b.score - a.score).slice(0, 5)
    if (!best.length) return
    const {items: answers} = await json(`${SO}questions/${best.map(q => q.question_id).join(';')}/answers?order=desc&sort=votes&site=stackoverflow&pagesize=60&filter=${encodeURIComponent(BODY)}`)
    for (const q of best) {
      const same = b.add(1, 'Stack Overflow', plain(q.title), `${plural(q.score, 'vote')}. Tags: ${q.tags.join(', ')}.`, [me], {links: [['Open the question', q.link]]})
      const a = answers.filter(a => a.question_id === q.question_id).sort((a, b) => b.score - a.score || b.is_accepted - a.is_accepted)[0]
      if (a) answer('Stack Overflow', tidy(plain(a.body_markdown)), `${plural(a.score, 'vote')}${a.is_accepted ? ', accepted by the person who asked' : ''}.`, same, a.link)
    }
  }
  const issues = async () => {
    const look = n => search('issues', `${words.split(' ').slice(0, n).join(' ')} in:title is:issue is:closed reason:completed`, '&per_page=4')
    let {items} = await look(9); if (!items.length && words.split(' ').length > 5) ({items} = await look(5))
    await Promise.all(items.map(async i => {
      const where = i.repository_url.split('/').slice(-2).join('/')
      const same = b.add(1, 'GitHub', i.title, `Reported in ${where} and closed as done. ${plural(i.comments, 'comment')}.`, [me], {links: [['Open the report', i.html_url]]})
      if (!i.comments) return
      const said = await extra(github(`repos/${where}/issues/${i.number}/comments?per_page=100`), missing, 'some comments')
      const a = said?.filter(c => c.user?.type !== 'Bot').map(c => ({...c, up: c.reactions?.['+1'] || 0, team: /OWNER|MEMBER|COLLABORATOR/.test(c.author_association)})).sort((a, b) => b.up - a.up || b.team - a.team)[0]
      if (a && (a.up || a.team)) answer('GitHub', tidy(a.body), `${a.up ? `Marked as useful by ${people(a.up)}` : 'Written by the project team'}.`, same, a.html_url)
    }))
  }
  const answer = (area, body, note, from, url) => body && b.add(2, area, short(headline(body), 80), `${note}\n\n${short(body, 700)}`, [from], {links: [['Open the whole answer', url]]})
  const failed = (await Promise.allSettled([overflow(), issues()])).filter(r => r.status === 'rejected')
  if (failed.length === 2) throw failed[0].reason
  if (b.set.items.length === 1) throw new Error(`Nobody seems to have reported "${words}". Paste only the error message, without names from your own code.`)
  b.set.about = `${failed.length ? failed[0].reason.message + ' ' : ''}Check that a case matches yours, including the version, before you copy its answer.`
  return b.set
}

export const run = (text, kind = guess(text).kind) => {
  if (kind === 'code') return checkCode(text)
  if (kind === 'error') return solve(text)
  if (kind === 'find') return find(text)
  const at = guess(text)
  if (kind === 'compare') return compare(at.repos || [])
  if (kind === 'user') {
    const user = at.user || at.owner || /^[\w-]+$/.exec(text.trim())?.[0]
    if (!user) throw new Error('Type the name of a GitHub account, for example @expressjs.')
    return checkUser(user)
  }
  if (at.kind !== 'repo') throw new Error('Paste the address of a repository, for example github.com/expressjs/express.')
  return checkRepo(at)
}
