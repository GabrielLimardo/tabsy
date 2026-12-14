// Genera site/licencias.html con las licencias de las dependencias que van dentro de la app.
// Uso: node scripts/licenses.mjs   (hay que haber hecho npm install)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

const root = process.cwd();
const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'));
const seen = new Map();

function find(name, from) {
  let dir = from;
  for (;;) {
    const p = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(p)) return p;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function walk(name, from) {
  const p = find(name, from);
  if (!p) return;
  const pkg = JSON.parse(readFileSync(p, 'utf-8'));
  const key = `${pkg.name}@${pkg.version}`;
  if (seen.has(key)) return;
  const lic = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? (pkg.licenses ?? []).map((l) => l.type).join(' OR ') ?? '?';
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url ?? pkg.homepage ?? '';
  seen.set(key, { name: pkg.name, version: pkg.version, license: lic || '?', url: repo.replace(/^git\+/, '').replace(/\.git$/, '') });
  for (const dep of Object.keys(pkg.dependencies ?? {})) walk(dep, dirname(p));
}

for (const dep of Object.keys(rootPkg.dependencies)) walk(dep, root);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rows = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
const link = (u) => (/^https?:\/\//.test(u) ? `<a href="${esc(u)}" rel="noopener">${esc(u.replace(/^https?:\/\//, ''))}</a>` : esc(u));
const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tabsy · Licencias de terceros / Third-party licenses</title>
<link rel="icon" type="image/png" href="img/icono-512.png">
<style>
  body { font: 16px/1.55 system-ui, sans-serif; max-width: 860px; margin: 0 auto; padding: 24px; color: #e8eaf0; background: #0b0d12; }
  h1, h2 { line-height: 1.25; } a { color: #8fb0ff; } .muted { color: #aab2c2; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; } th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #2a2f3a; vertical-align: top; word-break: break-word; }
  :focus-visible { outline: 3px solid #8fb0ff; outline-offset: 2px; }
</style>
</head>
<body>
<h1>Tabsy — Licencias de terceros</h1>
<p>Tabsy es software libre (<a href="https://github.com/GabrielLimardo/tabsy/blob/main/LICENSE">AGPL-3.0</a>) y usa estas bibliotecas de código abierto, cada una con su propia licencia. Esta lista se genera desde las dependencias de la versión ${esc(rootPkg.version)} (<code>node scripts/licenses.mjs</code>).</p>
<p lang="en" class="muted">Tabsy is free software (AGPL-3.0) and includes the open-source libraries below, each under its own license. The list is generated from the dependencies of version ${esc(rootPkg.version)}.</p>
<h2>Otros recursos / Other resources</h2>
<ul>
  <li><strong>Tesseract OCR</strong> (Apache-2.0) y sus datos de idioma, descargados bajo demanda desde cdn.jsdelivr.net para leer tickets en el teléfono.</li>
  <li>Tipografía: la del sistema del dispositivo (no se incluye ninguna fuente). Iconos de la interfaz: emojis del sistema. El logotipo, las capturas y las imágenes de la web son de Nimbo Labs.</li>
</ul>
<h2>Bibliotecas / Libraries (${rows.length})</h2>
<table>
<thead><tr><th>Paquete</th><th>Versión</th><th>Licencia</th><th>Origen</th></tr></thead>
<tbody>
${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.version)}</td><td>${esc(r.license)}</td><td>${link(r.url)}</td></tr>`).join('\n')}
</tbody>
</table>
<p><a href="privacidad.html">Privacidad</a> · <a href="terminos.html">Términos y aviso legal</a></p>
</body>
</html>
`;
writeFileSync(join(root, 'site', 'licencias.html'), html);
writeFileSync(join(root, 'public', 'licenses.html'), html.replace('href="img/icono-512.png"', 'href="/icon-512.png"'));
console.log(`${rows.length} paquetes`);
const bad = rows.filter((r) => !/^(MIT|ISC|Apache-2\.0|BSD|0BSD|MPL|BlueOak|CC0|Unlicense|\(?MIT)/i.test(r.license));
if (bad.length) console.log('Revisar:', bad.map((r) => `${r.name}: ${r.license}`).join('; '));
