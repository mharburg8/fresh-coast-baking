// Remove design-kit folders the site never loads, so the deploy stays small.
import { rmSync, existsSync } from 'node:fs';
const drop = ['photos', 'scenes', 'objects', 'effects', 'layout/img', 'moments/_demo', 'components', 'backgrounds', 'diagrams', 'starter.html'];
// effects: keep fx.js and the one effect the page uses
import { readdirSync } from 'node:fs';
if (existsSync('dist/assets/effects')) for (const f of readdirSync('dist/assets/effects')) if (!['fx.js', 'gradient-mesh'].includes(f)) rmSync(`dist/assets/effects/${f}`, { recursive: true, force: true });
for (const d of drop) { const p = `dist/assets/${d}`; if (existsSync(p)) rmSync(p, { recursive: true, force: true }); }
console.log('pruned kit folders:', drop.join(', '));
