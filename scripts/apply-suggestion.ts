// Writes one suggestion into the files in data/.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyToCard, applyToMap, type Change, type Empire, type Realm } from '../src/lib/change.ts';

/**
 * Replaces or adds one line of a border file. The files keep one realm per line,
 * so a suggestion shows up as a one line difference.
 */
function writeMap(path: string, change: Change) {
  // a Windows checkout can have turned the line ends into CRLF
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const { features } = JSON.parse(lines.join('\n')) as { features: Realm[] };
  const end = features.length + 1;
  if (!lines[0].endsWith('"features":[') || lines[end] !== ']}') throw new Error(`${path} is not laid out one realm per line.`);

  const { feature, index } = applyToMap(features, change);
  const text = JSON.stringify(feature);
  if (index === undefined) {
    lines[end - 1] += ',';
    lines.splice(end, 0, text);
  } else {
    lines[index + 1] = text + (index + 1 < features.length ? ',' : '');
  }
  writeFileSync(path, lines.join('\n'));
}

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

function writeCard(folder: string, change: Change) {
  const files = readdirSync(folder).filter((file) => file.endsWith('.json'));
  const found = files.find((file) => (JSON.parse(readFileSync(join(folder, file), 'utf8')) as Empire).name === change.name);
  const old = found ? (JSON.parse(readFileSync(join(folder, found), 'utf8')) as Empire) : undefined;

  let file = found;
  if (!file) {
    // names in other alphabets have no letters left to make a file name from
    const base = slug(change.name) || `realm-${[...change.name].map((c) => c.codePointAt(0)!.toString(36)).join('').slice(0, 40)}`;
    file = `${base}.json`;
    for (let n = 2; existsSync(join(folder, file)); n++) file = `${base}-${n}.json`;
  }
  writeFileSync(join(folder, file), `${JSON.stringify(applyToCard(old, change), null, 2)}\n`);
}

export function applySuggestion(data: string, change: Change) {
  const map = join(data, 'borders', `${change.year}.geojson`);
  if (!existsSync(map)) throw new Error('There is no map for that year.');
  writeMap(map, change);
  writeCard(join(data, 'empires'), change);
}
