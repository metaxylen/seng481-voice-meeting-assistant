// Writes SPEAKER-NOTES.md from the <aside class="notes"> blocks of index.html.
// Run: node docs/presentation/export-notes.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const slides = [...html.matchAll(/<section class="slide[^"]*" data-title="([^"]*)">([\s\S]*?)<\/section>/g)];
const decode = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
let out = '# Speaker notes\n\nGenerated from `index.html` by `export-notes.mjs`; edit the notes in `index.html`, not here.\n\n';
slides.forEach((m, i) => {
  const note = /<aside class="notes">([\s\S]*?)<\/aside>/.exec(m[2]);
  out += `## ${i + 1}. ${m[1]}\n\n${note ? decode(note[1].trim()) : '(no notes)'}\n\n`;
});
writeFileSync(join(dir, 'SPEAKER-NOTES.md'), out);
console.log(`wrote SPEAKER-NOTES.md for ${slides.length} slides`);
