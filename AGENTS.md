# Guide for AI agents

Read this before changing anything. It is short on purpose, like the project.
[README.md](README.md) covers running it, and [CONTRIBUTING.md](CONTRIBUTING.md) is the human side
(suggesting, reviewing, releasing).

## The rule above all: keep it simple

Histomaps is a static website that a few non-technical people look after. Its main feature is
that nothing has to be looked after. Every change should leave it easier to maintain, not harder.

- **No servers, databases or paid services.** Everything runs on free GitHub features (Pages,
  Actions, Issues). Nothing may need renewing, hosting or watching.
- **Few dependencies.** Seven at run time. Do not add one without asking. Twenty lines of your own
  code beat a package. The same goes for new config files, build steps, workflows and layers of
  abstraction.
- **Do not accommodate bad input. Turn it away and ask for it to be sent again.** A suggestion that
  skips the form is closed by the bot. A border too big for a link cannot be sent, instead of
  getting a paste fallback. Special cases are where complexity grows.
- **People are not technical.** Contributors and reviewers will never read code or logs. Words in the
  app and in bot comments are short and plain, and say what to do next. Explain your own work the
  same way.
- **Small changes.** One reason per pull request. Delete code that is no longer used. A new feature
  has to be worth the upkeep it adds.
- **Find the cause before fixing.** Reproduce a bug with a failing test (or in the browser), then
  fix it, then keep the test. Do not fix a problem you have not seen.

If something cannot be done simply, say so and ask. Do not build around it.

## Run it and check it

Node 24 (see `.nvmrc`).

    npm install
    npm run dev          # local site that reloads as you edit
    npm run validate     # checks everything in data/
    npm test             # all tests (one file: node --test tests/draft.test.ts)
    npm run build        # type-check, then build into dist/

Run `validate`, `test` and `build` before every pull request. CI runs the same three, and `main`
only accepts a pull request whose check passed (the rule applies to admins too).

## How it fits together

    data/borders/<year>.geojson   one map per year, negative is BCE; the timeline is just these files
    data/overlays/                optional extra detail for a map
    data/empires/<name>.json      description, years and sources of one realm
    src/                          the website (React, Leaflet, Tailwind, daisyUI)
    scripts/                      what GitHub Actions runs: the bot, the weekly release, the data check
    tests/                        node:test; fixtures/data is a frozen copy of data/

Adding a file to `data/` is enough: no list needs updating.

**The suggestion flow** is the part with moving pieces:

1. In the app, a person drags a border or edits text. `src/lib/draft.ts` turns that into a
   `Change` (what changed, and what it said before).
2. **Submit** opens a pre-filled GitHub issue (`issueLink` in `src/lib/change.ts`). The change is
   packed into the issue's "Change data" section. GitHub's own sign-in is the only login.
3. `.github/workflows/suggestions.yml` runs `scripts/suggestion-bot.ts`. It replies with a preview
   link and what would change, closes exact repeats, and closes anything not in the right format.
4. A maintainer comments `approve`. The bot saves it to `data/` on `main` through
   `scripts/apply-suggestion.ts`.
5. On Sundays `scripts/weekly-release.ts` releases anything new in `data/`, and the site updates.

| File | Does |
|---|---|
| `src/lib/change.ts` | The `Change` format, packing and unpacking it, applying it, the issue link. Used by the app **and** the bot |
| `src/lib/suggestions.ts` | Reading issues back, and which suggestions look like repeats |
| `src/lib/geometry.ts` | Border editing, trimming to the coast, comparing outlines |
| `src/lib/draft.ts` | Turns the edit panel into a `Change`, and says what is missing |
| `src/lib/github.ts` | Reads issues and pull requests from GitHub's public API |
| `src/components/Editor.tsx` | The edit panel |
| `src/App.tsx` | Wires the map, panels and review screens together |

## Rules that are easy to break

- **Code shared with the bot must run in Node as well as the browser.** Anything imported by
  `scripts/` or `tests/` (`change`, `compare`, `draft`, `geometry`, `github`, `report`,
  `suggestions`) uses `.ts` in its relative imports and must not touch `document`, `window`,
  `import.meta.glob` or the virtual modules. Node runs the `.ts` files directly, with no build step.
  `data.ts`, `placement.ts` and `storage.ts` are browser-only.
- **Text in an issue was written by a stranger.** The bot passes it to programs as arguments, never
  through a shell, and escapes it before repeating it (`plain` in `suggestion-bot.ts`). Keep it so.
- **`preview.yml` runs with write permission on pull requests from forks.** It must never check out
  or run anything from the pull request.
- **`main` is protected.** The bot puts each approved change on its own branch, marks it as checked
  and moves it onto `main`. `tests/bot.test.ts` runs this against a real git repository. Read it
  before touching the approval code.
- **A suggestion is refused if the map moved under it.** Each edit records a fingerprint of the
  border it started from, and what its text said before. Never "fix" that by overwriting.
- **A link to GitHub can hold about 7,500 characters.** That limits how big a change can be sent
  (`LINK_LIMIT`). Continent-sized new realms are over it.
- **Borders cannot cross themselves or cover open water.** Drawn shapes are trimmed to the coast.
- **Years are plain numbers, negative for BCE, with no year 0.**
- **The repository name is written in `REPO` in `src/lib/change.ts`** and in the links in the
  docs. If the repository moves, change those.
- **Files use LF line endings** (`.gitattributes`).

## Tests

- Add a test with every behaviour change. The bot, approval, packing and matching are all covered, so
  extend those files rather than starting new ones.
- Tests never touch the real `data/`. Use the helpers in `tests/helpers.ts` (`copyOfData`,
  `editOf`, `tempFolder`).
- To try the app against a fake GitHub, build with `VITE_GITHUB_API=<url>` pointing at a small
  server that serves `/repos/<owner>/<name>/issues`. GitHub's real list is limited to 60 requests an
  hour per visitor, so the app asks for it sparingly.

## Releasing

Everything on `main` goes out in a release. Data changes are released weekly by themselves. To ship
code, publish a release by hand with a tag like `v0.4.0`; pre-releases do not publish. If publishing
fails with "multiple artifacts named github-pages", do not re-run it: turn the release into a
pre-release and back, which starts a fresh run.

## Housekeeping

- A test issue closed by a maintainer counts in the app as "turned down" and warns people. Remove
  its `suggestion` label when closing a test.
- Scheduled workflows stop after 60 days with no commits on the repository. GitHub emails the
  owner first.
