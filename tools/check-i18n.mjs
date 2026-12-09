// Checks site/js/i18n.js: no key defined twice in a language (the later one silently wins), and every key in both English and Afrikaans.
// Run: node tools/check-i18n.mjs
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../site/js/i18n.js', import.meta.url), 'utf8');
const afAt = src.search(/\baf:\s*\{/);
const keysOf = (txt) => [...txt.matchAll(/(?:^\s+|,\s+|\{\s*)([a-z][a-z0-9_]*):\s*['`]/gm)].map((m) => m[1]);
const afEnd = src.indexOf('\n  };', afAt); // end of the dictionaries (code after it is not text)
const en = keysOf(src.slice(0, afAt)), af = keysOf(src.slice(afAt, afEnd > 0 ? afEnd : undefined));
const dupes = (list) => [...new Set(list.filter((k, i) => list.indexOf(k) !== i))];
const ignore = new Set(['from']); // false hit inside a sentence
const problems = [];
for (const [name, list] of [['English', en], ['Afrikaans', af]]) { const d = dupes(list).filter((k) => !ignore.has(k)); if (d.length) problems.push(`${name}: defined twice: ${d.join(', ')}`); }
const enS = new Set(en), afS = new Set(af);
const onlyEn = [...enS].filter((k) => !afS.has(k) && !ignore.has(k)), onlyAf = [...afS].filter((k) => !enS.has(k) && !ignore.has(k));
if (onlyEn.length) problems.push('Missing in Afrikaans: ' + onlyEn.join(', '));
if (onlyAf.length) problems.push('Missing in English: ' + onlyAf.join(', '));
console.log(problems.length ? problems.join('\n') : `i18n OK (${enS.size} keys in both languages)`);
process.exit(problems.length ? 1 : 0);
