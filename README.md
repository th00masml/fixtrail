# Fixtrail: from a bug to its fix, as a map

**Open it: <https://th00masml.github.io/fixtrail/>**

Paste a repository, an error or a piece of code. The answer is a map: what was found, what to do about it, and where to go next.

[![Pasted code with one problem traced to its fix](preview.png)](https://th00masml.github.io/fixtrail/)

**Try it in ten seconds, nothing to install:**

- [Check a GitHub account](https://th00masml.github.io/fixtrail/#check/th00masml): its public repositories beside the problems they share
- [Review a repository](https://th00masml.github.io/fixtrail/#check/expressjs/express): checks, security holes in packages, most wanted requests
- [Follow the guide](https://th00masml.github.io/fixtrail/#guide), itself a map: six steps from pasted code to a fix you have checked
- Or open [the page](https://th00masml.github.io/fixtrail/) and paste code or an error message; the review runs in your browser

## What you can paste

Paste one of these into the box at the top, or click an example below it. The page works out which one it is. No account and no key.

| You paste | You get |
|---|---|
| `@name` of a GitHub account | Its public repositories beside the problems they share, so you see which fix helps the most of them |
| A repository, such as `github.com/expressjs/express` | A code review, project checks, packages with known security holes, the most wanted requests, ideas for extensions, articles and similar projects |
| Two or three repositories, such as `expressjs/express fastify/fastify` | Good signs and warnings side by side. What they share is one card, so the differences stand out |
| A pull request link | A review of the added lines, plus its size, tests and description |
| Code or a diff | The same code review, done in your browser |
| An error message | What the official manual says, people who had the same error, the answers that helped, and ready searches in five places |
| A few words | Repositories that fit, grouped by language and linked by topic. Each can be checked with one click. Articles on the topic come with them |

## The panel on the left

- **Map.** Switch between maps or open a saved check, which works offline too. **Check again** asks for a fresh one. **History** lists what changed.
- **To do.** The steps in the map, with the most urgent on top. Tick what is done and the bar moves. Click a step to see its card. Each tick is saved at once.
- **Filter.** Find a word (press `/` to jump there), or show one kind, area, urgency or effort. **Hide what is done** takes away finished steps together with the problems they solve.
- **Arrange.** Group and sort, as described below.
- **Take with you.** Copy the to-do list as text for a GitHub issue, copy the link, or download the map as a CSV file.

Click a card to light up everything it stands on and everything it feeds. The panel opens where it does not cover that path. The left and right arrow keys follow the lines, and up and down go through the column. A step can be ticked in its own panel too, and **Next to do** opens the next one.

Every ball is a card, and the more links it has the larger it is. A stem leads to what follows from it, and a star ends a path or marks a step as done. The columns are the kinds of cards and the rows are the areas. Click the name of a row to fold it to one line, so the rest gets larger. A search looks into folded rows too.

Above the map stand the cards that lead to the most others, have the most links or the highest number, and how many of the most urgent steps are left. They are counted from the map itself. Under the name of a row is its number of cards and open steps.

Click a heading in the panel to fold that part. The page remembers it.

## What is saved

Checks, ticks, the chosen grouping and your own table are saved in a database in your browser (IndexedDB). There is no account and nothing to set up. Of pasted code only the findings are saved, not the code. For an error or a search the words you looked for are saved too.

- **History** shows the last 200 changes. Each check and each saved version of your table has a **Go back to this** button.
- **Save a copy** puts everything in one file, and **Load a copy** adds it in another browser. If a map is in both places, the one changed later stays.
- The last 50 checks are kept. Older ones make room for new ones.
- You can delete one map with its history, or everything.

The database belongs to one browser on one device. Clearing the browser's site data deletes it, so save a copy of what matters, or connect your own database as described next.

## Sync between devices with your own Supabase

Optional. The page works fully without it. If you want the same maps on several devices, connect a Supabase project that belongs to you:

1. Open the [Supabase dashboard](https://supabase.com/dashboard), sign up and create a new project.
2. Open **SQL Editor**, paste [supabase.sql](supabase.sql) and press **Run**. It makes one table.
3. Open **Authentication**, then **Users**, and press **Add user**. Type an email and a new password, and turn on **Auto Confirm User**.
4. In the project settings, copy the **Project URL** and the **publishable key**.
5. On the page, press **Connect Supabase** under **Map**, fill in the form and press **Connect**. Do the same on every device.

Changes are sent about a second after you make them. Another device receives them when you open the page or come back to it. For each map the later change wins, so finish on one device before you go on with the same map on another. Offline changes are sent later. The history itself stays in each browser.

**Is it safe?** The table can be read only after signing in, and each user reaches only their own rows. The publishable key is made for use in browsers. Never paste the secret key; the page refuses it. The password goes only to your project and is not saved, but the browser keeps a sign-in token until you press **Disconnect**.

**Free plan.** Supabase may pause a free project after about a week with little use. Your maps stay in the browser meanwhile. Restore the project in the dashboard and syncing goes on.

## Sort and group

Under **Arrange**, group the cards by area, kind or number of links, and sort them by fewest crossings, links, name or the order added. Fewest crossings is the start: it moves linked cards next to each other so the lines are easy to follow. Each map adds its own ways:

| Map | Also sort by |
|---|---|
| Code review | Urgency, effort, number of places, and for a repository stars, last change, licence and likes |
| Account | Urgency, effort, number of repositories, stars, last change and licence |
| Error | Votes, date asked, accepted answer |
| Search | Stars, last change, licence and likes |
| Your own table | Any extra column, such as Priority, Date or Hours |

Urgency, effort, licence, accepted answer and columns with a few repeated words can also group the cards. **Reverse order** turns any sorting around. Urgency follows the kind of problem and effort is a rough guess, so neither knows your project.

## From a finding to a fix

- **Solutions, articles and tools.** A step links to answers on Stack Overflow and to tools that find or fix the problem, and the card after it to articles that explain it. This list was picked by hand and every address was checked on 28 December 2026.
- **Ideas for extensions.** Some follow from the files, such as a live version, type definitions, a container or automatic updates. Others are topics that similar projects name and yours does not. Those are hints, not advice.
- **Missing files, ready to commit.** Click a step such as "Add a .gitignore" and open GitHub with the file filled in: `.gitignore`, README, contributor guide, automatic package updates or a test workflow. You read it and press Commit there. The workflow is offered only for JavaScript, Python and Go projects that already have tests.
- **Prompt for AI.** Copies the problems with their places, for Claude, Cursor, Copilot or another assistant. It asks the assistant to confirm each problem before changing anything.
- **Changes since last time.** Check the same repository or account again and see what is gone and what is new.
- **Badge.** Copies a README badge with the number of project checks passed. It shows the month it was made and does not update itself, but it links to a fresh check.
- **Keep in my map.** Adds the answer to your own data, which over time becomes a log of errors and their fixes.

The prompt, the badge and keeping are under **Next steps**. The rest appears by itself.

A link such as `https://th00masml.github.io/fixtrail/#check/expressjs/express` opens a fresh check of that repository. Leave out the project name to check the account.

## What the review can and cannot do

It looks for about twenty well-known mistakes, such as keys in the code, queries glued from text, swallowed errors and missing tests. These are fixed rules, not a person or an AI model. They can be wrong and they miss problems in the logic, so check each finding.

- JavaScript, TypeScript and Python have the most rules. PHP, Java, C# and Go have a few.
- In a repository it reads 24 code files, taking turns between those that guard the door (login, API, payments) and the largest ones, and says how many there are. For an account it reads the 12 repositories changed last, six files in each, and leaves out forks, archived and empty ones.
- Packages are checked when `package-lock.json` or `requirements.txt` gives exact versions.
- Private repositories cannot be read. Paste their code instead.
- GitHub lets one visitor make 60 requests an hour and 10 searches a minute. A repository check uses two requests and up to three searches, an account check up to 13 requests, a comparison two for each repository.

## What leaves your browser

| You use | What is sent |
|---|---|
| Pasted code, your own table | Nothing |
| An account, repository or pull request | Its name to GitHub, and package names with versions to [OSV](https://osv.dev). For a single repository, also up to two of its topics and its language to [dev.to](https://dev.to), for articles |
| An error | One line of the message to Stack Overflow and GitHub. Paths, addresses, e-mails and long codes are removed first, but look it over if it may hold something private |
| Sync, if you connect it | Your maps, ticks and own table to your own Supabase project |
| A search | Your words to GitHub, and up to three of them to dev.to |

Without sync, what is saved stays in your browser. A badge loads its picture from shields.io.

## Your own data

Press **Add yours** under **Map**, then paste cells from a spreadsheet or open a CSV file. One row is one card:

| Name | Kind | Area | Stands on | Description | Link |
|---|---|---|---|---|---|
| Works here, fails in the build | Error | Release | | Tests pass on every laptop | |
| Different package versions | Cause | Release | Works here, fails in the build | No lock file | |
| Commit the lock file | Fix | Release | Different package versions | | https://docs.npmjs.com |

Only **Name** is needed. A kind called Task, Step, Fix or To do makes a list to tick off. Any other column with a heading becomes something to sort by. Kinds run from left to right in the order they first appear, and the last one is highlighted. If something is wrong, the page says which row to fix. The table stays in your browser.

The first map is a guide to the page. The four sample maps use invented data: a bug log, a product team, an online shop and a learning plan.

## Publish your own copy

Put a CSV file in `data/` and add its name to [data/maps.json](data/maps.json). That is the only list. The first map in it opens first. Everything in a published copy is public.

## How it is built

Plain HTML, CSS and JavaScript, with no dependencies, no build step and no server.

- [review.js](review.js) holds the rules and works out what was pasted. A new rule is one entry in a list.
- [dev.js](dev.js) asks GitHub, Stack Overflow, OSV and dev.to, and turns the answers into a map.
- [library.js](library.js) holds the solutions, articles and tools for each finding, the manuals for errors, and the rules for extension ideas.
- [panel.js](panel.js) makes the to-do list, works out what is finished and writes the list as text.
- [db.js](db.js) saves maps and their history, and makes and reads copies.
- [sync.js](sync.js) exchanges maps with a Supabase project, and [supabase.sql](supabase.sql) makes the table there.
- [sort.js](sort.js) puts cards in order and in groups.
- [actions.js](actions.js) makes the files, the prompt, the badge and the comparison with the last check.
- [table.js](table.js) reads and writes tables.
- [fonts](fonts) holds Barlow and Old Standard, both under the SIL Open Font License. [sky.svg](sky.svg) is the background.
- [app.js](app.js) lays out the cards, trying several widths and arrangements and keeping the one with the largest text.

```
python -m http.server 8000
node --test
```

Answers from Stack Overflow are shown as short excerpts with a link to the author's full answer, under CC BY-SA.

## Licence

[MIT](LICENSE). Use, change and share the code, and keep the licence text with it.
