// Fabrique les icônes PNG à partir de icone.svg.
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const nav = await chromium.launch({ channel: 'chrome', headless: true }), svg = readFileSync('public/icone.svg', 'utf8');
for (const n of [192, 512]) { const p = await nav.newPage({ viewport: { width: n, height: n } }); await p.setContent(`<style>body{margin:0}svg{width:${n}px;height:${n}px;display:block}</style>${svg}`); await p.screenshot({ path: `public/icone-${n}.png` }); }
await nav.close();
