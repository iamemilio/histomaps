# Histomaps

A historical atlas: a world map and a timeline showing empires and their borders.
Built with Vite, TypeScript, React, Leaflet, Tailwind and daisyUI. No server and no database.

## Run it

You need [Node.js](https://nodejs.org) 24.

    npm install
    npm run dev

Then open the address it prints. (Opening `index.html` by double-clicking will not work.)

| Command | Does |
|---|---|
| `npm run dev` | Local server that reloads as you edit |
| `npm run validate` | Checks everything in `data/` |
| `npm test` | Unit tests for edits, data writing and the approval job |
| `npm run build` | Type-checks and builds the site into `dist/` |

## Where things live

    data/borders/<year>.geojson   one map snapshot per year (negative is BCE)
    data/overlays/<year>.geojson  optional extra detail for a snapshot
    data/empires/<name>.json      facts about one empire
    src/lib/data.ts               loads the data
    src/components/               map, timeline, search, filters
    .github/workflows/            checks and publishing

## Working on it with an AI agent

Start with [AGENTS.md](AGENTS.md).

## Publish

Publish a release with a tag that starts with `v`, such as `v1.0.0`. The site then updates at
<https://iamemilio.github.io/histomaps/>. Pre-releases do not publish.

Approved map suggestions collect on `main` and are released once a week (see
[CONTRIBUTING.md](CONTRIBUTING.md#the-weekly-release)).

## Licence

This project is licensed under **GPL-3.0** (see `LICENSE`). The border data in `data/borders/` and
`data/overlays/` is adapted and simplified from
[Historical Basemaps](https://github.com/aourednik/historical-basemaps) by A. Ourednik, also GPL-3.0.
