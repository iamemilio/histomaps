import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const borders = fileURLToPath(new URL('./data/borders/', import.meta.url));
const indexId = '\0virtual:realm-index';

/** Lists which maps each name appears on, so search does not have to download them all. */
function realmIndex(): Plugin {
  return {
    name: 'realm-index',
    resolveId: (id) => (id === 'virtual:realm-index' ? indexId : undefined),
    // rebuild the list when a map is added or removed while `npm run dev` is running
    configureServer(server) {
      const refresh = (file: string) => {
        if (!resolve(file).startsWith(resolve(borders))) return;
        const index = server.moduleGraph.getModuleById(indexId);
        if (index) server.moduleGraph.invalidateModule(index);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', refresh).on('unlink', refresh);
    },
    load(id) {
      if (id !== indexId) return;
      const realms: Record<string, number[]> = {};
      for (const file of readdirSync(borders).filter((f) => f.endsWith('.geojson'))) {
        this.addWatchFile(borders + file);
        const year = Number(file.replace('.geojson', ''));
        for (const { properties } of JSON.parse(readFileSync(borders + file, 'utf8')).features) {
          if (!properties.name) continue;
          const years = (realms[properties.name] ??= []);
          if (!years.includes(year)) years.push(year);
        }
      }
      for (const years of Object.values(realms)) years.sort((a, b) => a - b);
      return `export default ${JSON.stringify(realms)};`;
    },
  };
}

export default defineConfig({
  // Relative paths, so the build works under any GitHub Pages repo name.
  base: './',
  plugins: [realmIndex(), react(), tailwindcss()],
});
