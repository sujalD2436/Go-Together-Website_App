import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = join(root, 'dist');
const assets = ['index.html', 'style.css', 'app.js', 'js', 'styles'];
const apiBase = process.env.GOTOGETHER_API_BASE ? new URL(process.env.GOTOGETHER_API_BASE) : null;
if (apiBase && !['http:', 'https:'].includes(apiBase.protocol)) {
  throw new Error('GOTOGETHER_API_BASE must be an HTTP or HTTPS URL.');
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const asset of assets) {
  await cp(join(root, asset), join(output, asset), { recursive: true });
}
if (apiBase) {
  const index = join(output, 'index.html');
  const html = await readFile(index, 'utf8');
  const value = JSON.stringify(apiBase.href.replace(/\/$/, '')).replace(/</g, '\\u003c');
  await writeFile(index, html.replace('</head>', `<script>window.GOTOGETHER_API_BASE = ${value};</script>\n</head>`));
}
console.log('Website assets built in web/dist');
