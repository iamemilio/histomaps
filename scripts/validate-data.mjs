// Checks every file in data/. Run with `npm run validate`; CI runs it on each pull request.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const year = z.number().int().min(-10000).max(2100);
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4);

const feature = z.strictObject({
  type: z.literal('Feature'),
  properties: z.strictObject({
    name: z.string(),
    label: position.optional(),
    area: z.number().nonnegative().optional(),
    partOf: z.string().optional(),
    color: z.string().optional(),
  }),
  geometry: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1) }),
    z.strictObject({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring).min(1)).min(1) }),
  ]),
});

const collection = z.strictObject({
  type: z.literal('FeatureCollection'),
  replaces: z.string().optional(),
  features: z.array(feature).min(1),
});

const empire = z.strictObject({
  name: z.string().min(1),
  valid: z.array(z.tuple([year, year]).refine(([from, to]) => from <= to, 'start year is after end year')).optional(),
  summary: z.string().optional(),
  sources: z.array(z.string().min(1)).min(1, 'add at least one source'),
});

// another folder can be given, which is how the tests check what they write
const root = process.argv[2] ? pathToFileURL(`${resolve(process.argv[2])}/`) : new URL('../data/', import.meta.url);
const problems = [];
const names = new Set();

function check(folder, extension, schema, fileName) {
  const directory = new URL(`${folder}/`, root);
  const results = [];
  for (const file of readdirSync(directory).sort()) {
    const where = `data/${folder}/${file}`;
    if (!file.endsWith(extension) || !fileName.test(file.slice(0, -extension.length))) {
      problems.push(`${where}: unexpected file name`);
      continue;
    }
    try {
      const parsed = schema.safeParse(JSON.parse(readFileSync(new URL(file, directory), 'utf8')));
      if (parsed.success) results.push([where, parsed.data]);
      else problems.push(`${where}:\n${z.prettifyError(parsed.error)}`);
    } catch (error) {
      problems.push(`${where}: ${error.message}`);
    }
  }
  return results;
}

const yearName = /^-?\d+$/;
for (const folder of ['borders', 'overlays']) {
  for (const [, data] of check(folder, '.geojson', collection, yearName)) {
    for (const f of data.features) names.add(f.properties.name);
  }
}

const seen = new Set();
for (const [where, data] of check('empires', '.json', empire, /^[a-z0-9-]+$/)) {
  if (seen.has(data.name)) problems.push(`${where}: "${data.name}" already has a file`);
  seen.add(data.name);
  if (!names.has(data.name)) console.warn(`Warning: ${where}: no map feature is named "${data.name}" (check the spelling)`);
}

if (problems.length) {
  console.error(problems.join('\n\n'));
  process.exit(1);
}
console.log('Data is valid.');
