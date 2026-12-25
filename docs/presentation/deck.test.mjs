// Run: node docs/presentation/deck.test.mjs   (pure helpers only, no browser)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const d = require('./deck.js');

// camera cancels the slide: translate then rotate, inverse is rotate(-ry) then translate(-xyz)
for (let i = 0; i < 14; i++) {
  const p = d.poseFor(i);
  assert.match(d.slideTransform(p), /^translate3d\(.*\) rotateY\(.*deg\)$/);
  assert.match(d.cameraTransform(p), /^rotateY\(.*deg\) translate3d\(.*\)$/);
}
assert.equal(d.poseFor(0).x, 0);
assert.equal(d.poseFor(3).x, 6900);
assert.equal(d.formatCount(46.2, 2), '46.20');
assert.equal(d.formatCount(2061), '2061');
assert.equal(d.clamp(5, 0, 3), 3);
assert.equal(d.fitScale(1920, 1080), 1);
assert.equal(d.fitScale(960, 1080), 0.5);
assert.ok(d.rowY(1, 100, 500) === 100 && d.rowY(0, 100, 500) === 500);
// data sanity: eight values per source file, same length
assert.equal(d.DATA.latency.before.length, d.DATA.latency.after.length);
assert.equal(d.DATA.latency.clips.length, 10);
// median of the ten per-clip medians (not the published median over all 20 runs, which is 2061 and 740 in EVALUATION.md)
const med = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length / 2; return (s[m - 1] + s[m]) / 2; };
// the HTML: 14 slides, every one with notes, every image exists, no internal codes or open-gap markers on a slide
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const sections = [...html.matchAll(/<section class="slide[^"]*" data-title="([^"]*)">([\s\S]*?)<\/section>/g)];
assert.equal(sections.length, 14);
for (const [, title, body] of sections) {
  assert.match(body, /<aside class="notes">/, 'notes missing on ' + title);
  const visible = body.replace(/<aside class="notes">[\s\S]*?<\/aside>/, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(visible, /\bD-\d+\b|\bT-\d+\b|\bGAP\b/, 'internal code on slide ' + title);
}
for (const m of html.matchAll(/<img src="([^"]+)"/g)) assert.ok(existsSync(join(dir, m[1])), 'missing image ' + m[1]);
assert.ok(sections.some(([, t]) => t === 'Live video'));
assert.ok(sections.some(([, t]) => t === 'AI assistant'), 'the AI assistant has its own slide');
// no page numbers and no slogan slide
assert.doesNotMatch(readFileSync(join(dir, 'deck.js'), 'utf8'), /\(current \+ 1\)/, 'the HUD must not show a slide number');
assert.doesNotMatch(readFileSync(join(dir, 'deck.js'), 'utf8'), /className = 'num'|padStart\(2, '0'\) \+ ' \/ '/, 'slides must not carry a page counter');
assert.doesNotMatch(readFileSync(join(dir, 'deck.css'), 'utf8'), /^\.num\b/m, 'no page counter style');
assert.doesNotMatch(html, /One link\. No app/i);
// every content slide (not cover) has a one-line message
for (const [, title, body] of sections) {
  if (/class="slide cover"/.test(body) || ['Cover', 'Thank you', 'Problem', 'Live demo'].includes(title)) continue;
  assert.match(body, /<p class="msg">/, 'one-line message missing on ' + title);
}
// every slide has a presenter placeholder in the speaker notes
assert.equal((readFileSync(join(dir, 'SPEAKER-NOTES.md'), 'utf8').match(/\*\*Presenter:\*\*/g) || []).length, 14);
assert.equal(med(d.DATA.latency.before), 2287);
assert.equal(med(d.DATA.latency.after), 747);
console.log('ok');
