// Runs after npm install: turns on the hooks in .githooks and makes pulls rebase, for this clone only.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
try {
  // Only when this folder is itself the repository, never a parent project that installed us.
  if (path.resolve(git('rev-parse', '--show-toplevel')) === process.cwd()) {
    git('config', 'core.hooksPath', '.githooks');
    git('config', 'pull.rebase', 'true');
  }
} catch {
  // Not a git clone, for example a downloaded zip. Nothing to set up.
}
