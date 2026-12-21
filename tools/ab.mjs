#!/usr/bin/env node
/**
 * Blind comparison helper.
 *   node tools/ab.mjs make <id> <old.png> <new.png>     -> shots/ab/<id>/1.png and 2.png in random order (key hidden)
 *   node tools/ab.mjs reveal <id>                        -> tells which one was new
 */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root = path.resolve(import.meta.dirname, '..'); const [cmd, id, a, b] = process.argv.slice(2); const keyDir = path.join(root, '.render-slots', 'ab'); fs.mkdirSync(keyDir, { recursive: true }); const dir = path.join(root, 'shots', 'ab', id ?? '_');
if (cmd === 'make') { fs.mkdirSync(dir, { recursive: true }); const flip = crypto.randomInt(2) === 1; const e = path.extname(a) || '.png'; fs.copyFileSync(flip ? b : a, path.join(dir, '1' + e)); fs.copyFileSync(flip ? a : b, path.join(dir, '2' + e)); const now = new Date(); for (const n of ['1', '2']) fs.utimesSync(path.join(dir, n + e), now, now); fs.writeFileSync(path.join(keyDir, id + '.json'), JSON.stringify({ new: flip ? 1 : 2, a, b })); console.log(`blind pair ready: ${path.relative(root, dir)}/1${e} and 2${e}`); }
else if (cmd === 'reveal') console.log(JSON.parse(fs.readFileSync(path.join(keyDir, id + '.json'), 'utf8')));
else { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
