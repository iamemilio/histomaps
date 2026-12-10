# Contributing

Most contributions are data, so you do not need to know React.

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
To add a new year, add a new file; it appears on the timeline by itself. Coordinates are
longitude then latitude. The timeline moves in steps of 10 years.

Optional feature properties: `label` (where the name is written), `area` (bigger names win
when labels overlap) and `partOf`. A feature without a `label` has no name on the map.

## Before opening a pull request

    npm install
    npm run validate
    npm run build

One empire or one change per pull request makes review easier.
