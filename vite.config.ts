import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Erzeugt nach dem Build dist/sw.js mit vollständiger Precache-Liste und Inhalts-Hash als Version. */
function serviceWorker(): Plugin {
  return {
    name: 'forge-sw',
    apply: 'build',
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) walk(p);
          else if (!f.endsWith('.map') && f !== 'sw.js') files.push(relative(dist, p).split('\\').join('/'));
        }
      };
      walk(dist);
      files.sort();
      const h = createHash('sha256');
      for (const f of files) h.update(f).update(readFileSync(join(dist, f)));
      const version = h.digest('hex').slice(0, 12);
      const tpl = readFileSync(join(process.cwd(), 'src/sw/sw.template.js'), 'utf8');
      writeFileSync(join(dist, 'sw.js'), tpl.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)])));
    },
  };
}

export default defineConfig({
  plugins: [preact(), serviceWorker()],
  base: './',
  build: { target: 'safari16', sourcemap: false, assetsInlineLimit: 0 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as never);
