import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = join(root, 'dist');
const assets = ['index.html', 'style.css', 'app.js', 'js', 'styles', 'assets', 'travel-guide.html'];
const apiBase = process.env.GOTOGETHER_API_BASE ? new URL(process.env.GOTOGETHER_API_BASE) : null;
const adClient = process.env.ADSENSE_CLIENT_ID || '';
const adSlot = process.env.ADSENSE_SLOT_ID || '';
if ((adClient || adSlot) && (!/^ca-pub-\d{16}$/.test(adClient) || !/^\d+$/.test(adSlot))) {
  throw new Error('Set both valid ADSENSE_CLIENT_ID and ADSENSE_SLOT_ID, or leave both unset.');
}
if (apiBase && !['http:', 'https:'].includes(apiBase.protocol)) {
  throw new Error('GOTOGETHER_API_BASE must be an HTTP or HTTPS URL.');
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const asset of assets) {
  await cp(join(root, asset), join(output, asset), { recursive: true });
}
if (adClient && adSlot) {
  await writeFile(join(output, 'assets/adsense-config.js'),
    `window.GOTOGETHER_ADSENSE = ${JSON.stringify({ client: adClient, slot: adSlot })};\n`);
}
if (apiBase) {
  const index = join(output, 'index.html');
  const html = await readFile(index, 'utf8');
  const value = JSON.stringify(apiBase.href.replace(/\/$/, '')).replace(/</g, '\\u003c');
  await writeFile(index, html.replace('</head>', `<script>window.GOTOGETHER_API_BASE = ${value};</script>\n</head>`));
}
console.log('Website assets built in web/dist');
