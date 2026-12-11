# Agent rules

Histomaps is a static site looked after by non-technical volunteers. Layout, commands and how a
suggestion travels are in [CONTRIBUTING.md](CONTRIBUTING.md). These are the rules.

## Keep it simple

- Use free GitHub features only: Pages, Actions, Issues.
- Add no server, database, account system or paid service.
- Use lightweight, well-kept packages that solve a big problem, as `polyclip-ts` does for clipping
  shapes. Write small things yourself. Name each new package, and why, in the pull request.
- Add no config file, build step, workflow or abstraction without a reason a maintainer accepts.
- Reject bad input. Do not accommodate it. A badly formed suggestion is closed and sent again. A
  change too big for the link is refused. No fallbacks and no special cases.
- Change one thing per pull request. Delete what is no longer used.
- Reproduce a bug with a failing test first. Then fix it. Keep the test.
- If it cannot be done simply, say so and ask.

## Write for non-technical people

- Keep text in the site and from the bot short and plain. Say what to do next.
- Explain your work in plain words. Never assume the reader reads code or logs.

## Always

- Run `npm run validate`, `npm test` and `npm run build` before opening a pull request.
- Change `main` only through a pull request.
- Add or extend a test with every change in behaviour.
- Build test data from `tests/helpers.ts`. Tests never touch the real `data/`.
- Use `.ts` in relative imports in the files that `scripts/` and `tests/` import: `change`,
  `compare`, `draft`, `geometry`, `github`, `report`, `suggestions`.
- Keep line endings LF.
- Write years as plain numbers, negative for BCE.

## Never

- Never use browser APIs (`document`, `window`, `import.meta.glob`, virtual modules) in the files
  the bot imports. `data.ts`, `placement.ts` and `storage.ts` are the browser-only ones.
- Never pass text from an issue through a shell. Pass it as an argument, and escape it with `plain`
  before repeating it.
- Never check out or run pull request code in `preview.yml`. It has write permission on forks.
- Never overwrite an approved change. A suggestion made against an older map is refused.
- Never weaken branch protection on `main`.
- Never allow a border to cross itself or cover open water.
- Never use year 0.
- Never leave the `suggestion` label on a test issue that is closed.

## Facts

- A link to GitHub holds about 7,500 characters (`LINK_LIMIT` in `src/lib/change.ts`).
- The repository name is `REPO` in `src/lib/change.ts`, and is written in the docs. Change both if
  it moves.
- Data changes are released weekly. Code is released by hand with a `v` tag.
- If publishing fails with "multiple artifacts named github-pages", do not re-run it. Turn the
  release into a pre-release and back.
- GitHub stops scheduled workflows after 60 days with no commits.
