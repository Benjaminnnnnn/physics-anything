#!/usr/bin/env node
// Builds materials.html from site/ and src/, and the list of clips in docs/materials-sources.md.   npm run materials
// npm test fails when either is out of date.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { MATERIALS } from '../dist/index.js';

const root = path.resolve(import.meta.dirname, '..');

async function page() {
  const { output } = await build({ configFile: path.join(root, 'site/vite.config.js'), logLevel: 'warn' });
  return output[0].source;
}

function sources(md) {
  const rows = MATERIALS.map(({ id, name, facts, source }) => `| [${name}](../src/physics/materials/${id}) | [${source.title.replace(/\|/g, '/')}](${source.url}) | ${source.by} | ${source.license} | ${facts.map(([l, v]) => `${l.toLowerCase()}: ${v}`).join('; ')} |`);
  return md.replace(/(<!-- materials -->\n)[\s\S]*?(\n<!-- \/materials -->)/, (_, a, b) => `${a}| Material | Clip | By | License | Measured |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}${b}`);
}

/** Every generated file: what it holds now and what it should hold. */
export async function generated() {
  const docs = 'docs/materials-sources.md';
  const now = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  return [
    { file: 'materials.html', now: now('materials.html'), wanted: await page() },
    { file: docs, now: now(docs), wanted: sources(now(docs)) },
  ];
}

if (process.argv[1] === import.meta.filename)
  for (const { file, now, wanted } of await generated()) {
    if (now !== wanted) fs.writeFileSync(path.join(root, file), wanted);
    console.log(file, now === wanted ? 'is up to date' : 'updated');
  }
