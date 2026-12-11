# Contributing

The technical side: running the project, how it fits together, reviewing suggestions, releasing and
editing the data. For what visitors see and how to suggest an edit, see [README.md](README.md).
AI agents also read [AGENTS.md](AGENTS.md), which holds the rules.

## Run it

You need [Node.js](https://nodejs.org) 24 (see `.nvmrc`).

    npm install
    npm run dev

Open the address it prints. (Opening `index.html` by double-clicking will not work.)

| Command | Does |
|---|---|
| `npm run dev` | Local server that reloads as you edit |
| `npm run validate` | Checks everything in `data/` |
| `npm test` | All tests. One file: `node --test tests/draft.test.ts` |
| `npm run build` | Type-checks and builds the site into `dist/` |

## How it fits together

Built with Vite, TypeScript, React, Leaflet, Tailwind and daisyUI. No server and no database.

    data/borders/<year>.geojson   one map per year (negative is BCE); the timeline is these files
    data/overlays/<year>.geojson  optional extra detail for a map
    data/empires/<name>.json      description, years and sources of one realm
    src/lib/                      logic shared by the site and the GitHub jobs
    src/components/               map, timeline, search, filters, edit panel
    scripts/                      what GitHub Actions runs: the bot, weekly release, data check
    tests/                        node:test; fixtures/data is a frozen copy of data/
    .github/workflows/            checks, the bot, previews and publishing

Adding a file to `data/` is enough: no list needs updating.

### How a suggestion travels

1. In the site, a person drags a border or edits text. `src/lib/draft.ts` turns that into a `Change`:
   what changed, and what it said before.
2. **Submit** opens a pre-filled GitHub issue (`issueLink` in `src/lib/change.ts`). The change is
   packed into the issue's "Change data" section. GitHub's sign-in is the only login.
3. `.github/workflows/suggestions.yml` runs `scripts/suggestion-bot.ts`. It replies with a preview
   link and what would change, closes exact repeats, and closes anything not in the right format.
4. A maintainer comments `approve`. The bot saves the change to `data/` on `main` through
   `scripts/apply-suggestion.ts`.
5. Every Sunday `scripts/weekly-release.ts` releases anything new in `data/`, and the site updates.

| File | Does |
|---|---|
| `src/lib/change.ts` | The `Change` format, packing it, applying it, the issue link. Used by the site **and** the bot |
| `src/lib/suggestions.ts` | Reading issues back, and which suggestions look like repeats |
| `src/lib/geometry.ts` | Border editing, trimming to the coast, comparing outlines |
| `src/lib/draft.ts` | Turns the edit panel into a `Change`, and says what is missing |
| `src/lib/github.ts` | Reads issues and pull requests from GitHub's public API |
| `src/components/Editor.tsx` | The edit panel |
| `src/App.tsx` | Wires the map, panels and review screens together |

## Pull requests

`main` only takes changes that have passed the checks, so every change goes through a pull request.
Before opening one:

    npm run validate
    npm test
    npm run build

One change per pull request makes review easier. A pull request that changes `data/` gets a
**review this change** link that shows it on the map before and after.

## Reviewing suggestions

Only maintainers can approve: people the owner has added to this repository with write access
(Settings, then Collaborators). Anyone else who comments `approve` is told no.

1. Open the suggestion under [Issues](https://github.com/iamemilio/histomaps/issues?q=is%3Aopen+label%3Asuggestion).
2. Press **Review this change** in the first comment. It opens the map at that spot, with Before and
   After buttons for the card and the border. Check the source.
3. To accept it, comment `approve`. To turn it down, press **Close issue**.

An exact repeat is closed automatically, and so is a suggestion that did not come through the map's
form. If another suggestion is waiting for the same realm, the first comment on the newer one names
it and says whether both can be approved. Approving never undoes an earlier approval: a suggestion
whose border or text has since changed is refused.

Approving saves the change to `data/` on `main` as its own commit. It does not change the live site
yet. A suggestion that was edited after it was sent cannot be approved.

A suggestion that a maintainer closes shows in the site as "turned down" and warns people who send
something similar. When closing a test issue, remove its `suggestion` label.

## The weekly release

Every Sunday at 22:00 UTC, if anything in `data/` has changed since the latest release, the
**Weekly map release** workflow cuts the next patch release (v0.2.1, then v0.2.2) and updates the
site. A release includes everything on `main`, code as well. To release sooner, open
**Actions → Weekly map release** and press **Run workflow**.

Code changes alone wait for someone to release them: publish a release with a tag that starts with
`v`, such as `v0.4.0`. The site then updates at <https://iamemilio.github.io/histomaps/>.
Pre-releases do not publish.

If publishing fails with "multiple artifacts named github-pages", do not re-run it. Turn the release
into a pre-release and back, which starts a fresh run.

GitHub switches scheduled workflows off after 60 days with no commits, and emails the owner first.

## Editing the data directly

Pull requests are the only way to add a new year.

### Add or improve an empire

Create `data/empires/<name-in-lowercase>.json`:

```json
{
  "name": "Byzantine Empire",
  "valid": [[330, 1204], [1261, 1453]],
  "summary": "One or two sentences, shown when the empire is selected.",
  "sources": ["Author, Title (year), page, or a link"]
}
```

- `name` must match the name used on the map exactly.
- `valid` (optional) lists the years the empire existed. Outside them it is drawn faded and dashed.
- `sources` is required. Borders and dates are often disputed, so say where yours came from.
- Years are plain numbers, negative for BCE (`-27` is 27 BCE). Do not use year 0.

### Edit borders

Edit `data/borders/<year>.geojson` in a GeoJSON editor such as [geojson.io](https://geojson.io) or QGIS.
To add a new year, add a new file; it becomes a new stop on the timeline and its names become
searchable. Coordinates are longitude then latitude.

Optional feature properties: `area` (bigger realms get their name first) and `partOf`.
Names are placed on the shape automatically.

## Trying the site against a fake GitHub

The site reads the issue list from GitHub's public API, which allows 60 requests an hour per
visitor. To try it without real issues, build with `VITE_GITHUB_API=<url>` pointing at a small
server that answers `/repos/<owner>/<name>/issues`.
