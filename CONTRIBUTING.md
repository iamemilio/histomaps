# Contributing

You do not need to know how to code.

## Suggest a change on the map

1. Right-click a realm (press and hold on a phone) and choose **Suggest an edit**, or use the
   button on its card. To add one that is missing, right-click and choose **Add a missing realm**.
2. Drag the border line to reshape it, or change the name, description or years. A realm cannot own
   open water: whatever you draw is trimmed to the coast. A border cannot cross itself. Say where it
   comes from.
3. Press **Submit**. A filled-in page opens; sign in if asked (an account is free) and
   press the green button.

One suggestion changes one realm on one year's map. For anything else, use **Report an issue** in
the menu.

After pressing the green button, go back to the map. It shows the suggestion as waiting, and lists
it under **Pending suggestions** in the menu on that device. If yours looks like one already
suggested, whether it is still waiting or was turned down, the edit panel lists up to three, the
closest to yours first. Press **Compare** to see theirs beside yours, on the map for a border, and
you are asked to confirm before yours is sent. A suggestion that changes nothing cannot be sent. A suggestion that did not come through the map's form is closed; send it again from the map.

## Reviewing suggestions

Only maintainers can approve: people the owner has added to this repository with write access
(Settings, then Collaborators). Anyone else who comments `approve` is told no.

1. Open the suggestion under [Issues](https://github.com/iamemilio/histomaps/issues?q=is%3Aopen+label%3Asuggestion).
2. Press **Review this change** in the first comment. It opens the map at that spot, with Before and After buttons for the card and the border. Check the source.
3. To accept it, comment `approve`. To turn it down, press **Close issue**.

An exact repeat is closed automatically. If another suggestion is waiting for the same realm, the
first comment on the newer one names it and says whether both can be approved. Approving never
undoes an earlier approval: a suggestion whose border or text has since changed is refused.

Approving saves the change to `data/` on `main` as its own commit. It does not change the live
site yet. A suggestion that was edited after it was sent cannot be approved.

## The weekly release

Every Sunday at 22:00 UTC, if anything in `data/` has changed since the latest release, the
**Weekly map release** workflow cuts the next patch release (v0.2.1, then v0.2.2) and updates the
site. A release includes everything on `main`, code as well. To release sooner, open
**Actions → Weekly map release** and press **Run workflow**.

GitHub switches scheduled workflows off after 60 days with no commits, and emails the owner first.

## Editing the files directly

Pull requests work too, and are the only way to add a new year. A pull request that changes `data/`
gets the same **review this change** link as a suggestion.

`main` only takes changes that have passed the checks, so every change goes through a pull request.

## Add or improve an empire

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

## Edit borders

Edit `data/borders/<year>.geojson` in a GeoJSON editor such as [geojson.io](https://geojson.io) or QGIS.
To add a new year, add a new file; it becomes a new stop on the timeline and its names become
searchable. Coordinates are longitude then latitude.

Optional feature properties: `area` (bigger realms get their name first) and `partOf`.
Names are placed on the shape automatically.

## Before opening a pull request

    npm install
    npm run validate
    npm test
    npm run build

One empire or one change per pull request makes review easier.
