# Contributing

You do not need to know how to code.

## Suggest a change on the map

1. Right-click a realm (press and hold on a phone) and choose **Suggest an edit**, or use the
   button on its card. To add one that is missing, right-click and choose **Add a missing realm**.
2. Drag the border line to reshape it, or change the name, description or years. A realm cannot own
   open water: whatever you draw is trimmed to the coast. A border cannot cross itself. Say where it
   comes from.
3. Press **Submit on GitHub**. A filled-in page opens; sign in if asked (an account is free) and
   press the green button.

One suggestion changes one realm on one year's map. For anything else, use **Report an issue** in
the menu.

## Reviewing suggestions

You need write access to this repository.

1. Open the suggestion under [Issues](https://github.com/iamemilio/histomaps/issues?q=is%3Aopen+label%3Asuggestion).
2. Follow the link in the first comment to see it on the map, before and after. Check the source.
3. To publish it, comment `approve`. To turn it down, press **Close issue**.

Approving saves the change to `data/` and publishes the site within a few minutes. This publishes
everything on `main`, including code that has not been released yet. A suggestion that was edited
after it was sent cannot be approved.

## Editing the files directly

Pull requests work too, and are the only way to add a new year.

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
