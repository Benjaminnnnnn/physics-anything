import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

const skills = fs.readdirSync('skills').map((dir) => ({ dir, text: fs.readFileSync(`skills/${dir}/SKILL.md`, 'utf8') }));
const all = (text, re) => [...new Set([...text.matchAll(re)].map((m) => m[1]))];

test('each skill can be found: folder, name, description and links agree', () => {
  for (const { dir, text } of skills) {
    const head = text.split('---')[1];
    assert.equal(head.match(/^name: (.+)$/m)?.[1], dir);
    const description = head.match(/^description: (.+)$/m)?.[1] ?? '';
    assert.ok(description.length > 50 && description.length <= 1024, `${dir}: description is ${description.length} characters`);
    assert.ok(!/: /.test(description), `${dir}: ": " in the description breaks the YAML`);
    for (const other of all(text, /\*\*(physics-[a-z]+)\*\*/g)) assert.ok(fs.existsSync(`skills/${other}/SKILL.md`), `${dir} points to missing skill ${other}`);
  }
});

test('skills only name tools, rules, commands and options that exist', () => {
  const server = fs.readFileSync('src/mcp/server.ts', 'utf8');
  const help = {};
  for (const { dir, text } of skills) {
    for (const tool of all(text, /`([a-z]+(?:_[a-z]+)+)[`(]/g)) assert.ok(server.includes(`'${tool}'`), `${dir}: no tool ${tool}`);
    for (const rule of all(text, /\b([A-Z0-9]{3,4}-\d{3})\b/g)) assert.ok(fs.existsSync(`guidance/rules/${rule}.json`), `${dir}: no rule ${rule}`);
    for (const line of all(text, /npx physics-anything ([^`\n#]+)/g)) {
      const command = line.split(' ')[0];
      help[command] ??= execFileSync('node', ['dist/cli.js', command, '--help'], { encoding: 'utf8' });
      assert.ok(help[command].includes(`physics-anything ${command}`), `${dir}: no command ${command}`);
      for (const option of all(line, /(--[a-z-]+)/g)) assert.ok(help[command].includes(option), `${dir}: ${command} has no ${option}`);
    }
  }
});
