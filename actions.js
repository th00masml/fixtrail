// What a developer can do with the result of a check. Plain text in, plain text out.
import {isTest} from './review.js'

const IGNORE = {
  js: 'node_modules/\ndist/\ncoverage/\n*.log\n', py: '__pycache__/\n*.pyc\n.venv/\n.pytest_cache/\ndist/\n*.egg-info/\n', go: 'bin/\n*.test\n*.out\n', java: 'target/\nbuild/\n.gradle/\n*.class\n', any: '',
}
const FAMILY = {JavaScript: 'js', TypeScript: 'js', Vue: 'js', Svelte: 'js', HTML: 'js', CSS: 'js', Python: 'py', 'Jupyter Notebook': 'py', Go: 'go', Java: 'java', Kotlin: 'java'}

// The steps that install and test the project, or nothing when guessing would be likely to fail.
function steps(family, has, pkg) {
  if (family === 'js') {
    if (has('yarn.lock') || has('pnpm-lock.yaml') || has('bun.lock') || has('bun.lockb') || pkg && !pkg.scripts?.test) return
    return ['uses: actions/setup-node@v7\n        with:\n          node-version: 24', ...pkg ? [has('package-lock.json') ? 'run: npm ci' : 'run: npm install', 'run: npm test'] : ['run: node --test']]
  }
  if (family === 'py') return ['uses: actions/setup-python@v7\n        with:\n          python-version: "3.14"', ...has('requirements.txt') ? ['run: pip install -r requirements.txt'] : has('pyproject.toml') || has('setup.py') ? ['run: pip install -e .'] : [], 'run: pip install pytest', 'run: pytest']
  if (family === 'go' && has('go.mod')) return ['uses: actions/setup-go@v7\n        with:\n          go-version-file: go.mod', 'run: go test ./...']
}

// A link that opens GitHub with the missing file filled in. Nothing is saved until the person presses Commit there.
export function ready(found, {repo, tree, pkg}) {
  const has = path => tree.some(f => f.path === path), family = FAMILY[repo.language], title = `# ${repo.name}\n\n${repo.description || 'One sentence: what this does and for whom.'}\n`
  const start = pkg ? `npm install\n${pkg.scripts?.start ? 'npm start' : 'npm test'}` : family === 'py' && has('requirements.txt') ? 'pip install -r requirements.txt' : 'the command that starts it'
  const open = (name, text, label = `Create ${name} on GitHub`) => [label, `${repo.html_url}/new/${encodeURIComponent(repo.default_branch)}?filename=${encodeURIComponent(name)}${text ? '&value=' + encodeURIComponent(text) : ''}`]
  if (found === 'No .gitignore') return open('.gitignore', `${IGNORE[family] ?? IGNORE.any}.env\n.DS_Store\n`)
  if (found === 'No licence') return open('LICENSE', '', 'Choose a licence on GitHub')
  if (found === 'No README') return open('README.md', `${title}\n## Start\n\n\`\`\`\n${start}\n\`\`\`\n\n## Example\n\nShow one thing it can do.\n`)
  if (found === 'No guide for contributors') return open('CONTRIBUTING.md', `# How to help\n\n1. Open an issue first for anything larger than a small fix.\n2. Copy the repository and make one change per pull request.\n3. Add a test for the change and run all tests.\n4. Say in the pull request what changes and why.\n`)
  if (found === 'Update packages automatically') {
    const kinds = [['npm', 'package.json'], ['pip', 'requirements.txt', 'pyproject.toml', 'setup.py'], ['gomod', 'go.mod'], ['cargo', 'Cargo.toml']].filter(([, ...f]) => f.some(has)).map(([k]) => k)
    if (tree.some(f => f.path.startsWith('.github/workflows/'))) kinds.push('github-actions')
    return open('.github/dependabot.yml', `version: 2\nupdates:\n${kinds.map(k => `  - package-ecosystem: ${k}\n    directory: /\n    schedule:\n      interval: monthly\n`).join('')}`, 'Create the Dependabot file on GitHub')
  }
  if (found === 'No automatic checks' && tree.some(f => isTest(f.path) || /_test\.go$/.test(f.path))) {
    const run = steps(family, has, pkg)
    if (run) return open('.github/workflows/test.yml', `name: Tests\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n${run.map(s => `      - ${s}\n`).join('')}`, 'Create the test workflow on GitHub')
  }
}

// A request for a coding assistant. The findings can be wrong, so it asks for a check before each change.
export function prompt(name, findings) {
  const place = p => p.path + (p.line ? ':' + p.line : '')
  return `Fix the problems below in ${name}.

For each one:
1. Open the place and check that the problem is real. This list comes from fixed rules and can be wrong. If it is not a problem, say why and leave the code alone.
2. Make the smallest change that solves it and keep everything else working.
3. Run the tests. Add one where the mistake could come back.
Never print the value of a key or password you find.

${findings.map((f, i) => {
    const more = f.places.length - 20, where = f.places.slice(0, 20).map(place).join(', ') + (more > 0 ? ` and ${more} more` : '')
    return `${i + 1}. ${f.found}${f.repo ? ` (${f.repo.name || f.repo})` : ''}\n   Why it matters: ${f.why.replace(/\n+/g, ' ')}\n   What to do: ${f.how}${where ? `\n   Where: ${where}` : ''}`
  }).join('\n\n')}
`
}

// A picture for the README. It carries its month, because it shows the day it was made and does not update itself.
export function badge({full, passed, total}, page, now = new Date()) {
  const part = text => encodeURIComponent(text.replace(/-/g, '--').replace(/_/g, '__').replace(/ /g, '_')), said = `${passed} of ${total} checks`
  const month = now.toLocaleString('en', {month: 'short', year: 'numeric'}), color = passed === total ? '4fc0ae' : passed / total >= .7 ? 'e6ad3c' : 'ff62a5'
  return `[![Knowledge map: ${said}](https://img.shields.io/badge/${part('knowledge map')}-${part(`${said}, ${month}`)}-${color})](${page}#check/${full})`
}

// Compares a check with the one before it, and adds what is gone and what is new to the map. Returns what to remember.
export function since(set, old, today = new Date().toISOString().slice(0, 10)) {
  const label = f => f.repo ? `${f.repo.name}: ${f.found}` : f.found, found = [...new Set(set.findings.map(label))]
  if (old) {
    const gone = old.found.filter(f => !found.includes(f)), fresh = found.filter(f => !old.found.includes(f))
    if (gone.length || fresh.length) {
      const area = set.areas.push({name: 'Since last time', about: 'Compared with ' + old.date}) - 1
      const card = (name, text, from) => set.items.push({id: String(set.items.length + 1), name, kind: 1, area, text, from, links: []})
      for (const f of gone) card('No longer found: ' + f, `It was there on ${old.date}.`, [])
      for (const f of fresh) card('New: ' + f, `It was not there on ${old.date}. The code may have changed, or a new security hole was made public.`, [])
    }
    set.about = `${gone.length || fresh.length ? `Since ${old.date}: ${gone.length} no longer found, ${fresh.length} new.` : `The same problems as on ${old.date}.`} ${set.about}`
  }
  return {date: today, found}
}
