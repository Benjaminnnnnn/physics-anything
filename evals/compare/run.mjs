#!/usr/bin/env node
// Gives a coding agent the same page and the same request, with and without physics-anything, and keeps what it writes.
//   npm run build:server && node evals/compare/run.mjs [runs per case, default 3] [case ...]
// Needs Claude Code, and uses your plan or API credit. Every run is kept in evals/compare/runs, good or bad. Delete that folder first to start over. Then run score.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CASES, page } from './cases.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const work = path.join(root, '.motion-lab/compare');
const out = path.join(import.meta.dirname, 'runs');
const MODEL = process.env.MODEL ?? 'claude-sonnet-5-6';
const AT_ONCE = 4;
const [runs = 3, ...only] = process.argv.slice(2);
const mcp = { 'physics-anything': { command: process.execPath, args: [path.join(root, 'dist/cli.js'), 'mcp'] } };

const jobs = [];
for (const c of CASES) if (!only.length || only.includes(c.id)) for (let n = 1; n <= +runs; n++) for (const side of ['without', 'with']) jobs.push({ c, n, side });

async function run({ c, n, side }) {
  const name = `${c.id}-${side}-${n}`, dir = path.join(work, name), kept = path.join(out, name);
  if (fs.existsSync(kept)) return; // never run one again to get a nicer answer
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), page(c));
  if (side === 'with') fs.cpSync(path.join(root, 'skills/physics-motion'), path.join(dir, '.claude/skills/physics-motion'), { recursive: true });
  // Only this folder's settings and only our server, so nothing else installed on this computer helps either side.
  const args = ['-p', c.ask, '--model', MODEL, '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: side === 'with' ? mcp : {} }),
    '--tools', 'Read,Edit,Write,Skill', '--allowedTools', 'mcp__physics-anything', 'Skill', '--permission-mode', 'acceptEdits', '--no-session-persistence', '--max-budget-usd', '1', '--output-format', 'stream-json', '--verbose'];
  const log = await new Promise((done) => {
    const p = spawn('claude', args, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.on('close', () => done(text));
  });
  const events = log.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const start = events.find((e) => e.subtype === 'init'), end = events.find((e) => e.type === 'result');
  const tools = events.flatMap((e) => (e.type === 'assistant' ? e.message.content.filter((q) => q.type === 'tool_use').map((q) => ({ name: q.name, ...(q.name.startsWith('mcp') && { input: q.input }) })) : []));
  if (!end || end.is_error) throw new Error(`${c.id} ${side} ${n}: ${end?.result ?? 'no result'}`);
  fs.mkdirSync(kept, { recursive: true });
  fs.copyFileSync(path.join(dir, 'index.html'), path.join(kept, 'index.html'));
  fs.writeFileSync(path.join(kept, 'run.json'), JSON.stringify({ model: start.model, tools, seconds: Math.round(end.duration_ms / 1000), usd: end.total_cost_usd, says: end.result }, null, 1));
  console.log(c.id, side, n, `${Math.round(end.duration_ms / 1000)} s`, tools.map((t) => t.name.split('__').pop()).join(' '));
}
const next = async () => { for (let j; (j = jobs.shift()); ) await run(j); };
await Promise.all(Array.from({ length: AT_ONCE }, next));
