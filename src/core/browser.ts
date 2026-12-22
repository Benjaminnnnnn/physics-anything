import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';

function findCachedPlaywrightChromium(): string | undefined {
  const home = os.homedir();
  const cacheDirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(home, 'Library', 'Caches', 'ms-playwright'),
    path.join(home, '.cache', 'ms-playwright'),
    path.join(home, 'AppData', 'Local', 'ms-playwright'),
  ].filter((d): d is string => Boolean(d));

  for (const cacheDir of cacheDirs) {
    if (!fs.existsSync(cacheDir)) continue;
    let entries: string[];
    try {
      entries = fs.readdirSync(cacheDir);
    } catch {
      continue;
    }

    // Prefer full chromium builds (newest revision first), then headless shell
    const chromiumDirs = entries
      .filter((e) => e.startsWith('chromium-') || e.startsWith('chromium_headless_shell-'))
      .sort((a, b) => {
        const aIsFull = a.startsWith('chromium-') ? 1 : 0;
        const bIsFull = b.startsWith('chromium-') ? 1 : 0;
        if (aIsFull !== bIsFull) return bIsFull - aIsFull;
        const aRev = Number.parseInt(a.split('-').pop() ?? '0', 10);
        const bRev = Number.parseInt(b.split('-').pop() ?? '0', 10);
        return bRev - aRev;
      });

    for (const dir of chromiumDirs) {
      const base = path.join(cacheDir, dir);
      const candidates = [
        // macOS arm64 / x64
        path.join(base, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(base, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(base, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(base, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
        path.join(base, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'),
        // Linux
        path.join(base, 'chrome-linux', 'chrome'),
        path.join(base, 'chrome-linux64', 'chrome'),
        path.join(base, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
        // Windows
        path.join(base, 'chrome-win', 'chrome.exe'),
        path.join(base, 'chrome-win64', 'chrome.exe'),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return undefined;
}

export async function launchChromium(options: { headful?: boolean } = {}): Promise<Browser> {
  const launchArgs = [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ];

  const baseOpts = {
    headless: !options.headful,
    args: launchArgs,
  };

  // 1. Try Playwright's exact bundled executable if present
  const expectedPath = chromium.executablePath();
  if (expectedPath && fs.existsSync(expectedPath)) {
    return chromium.launch(baseOpts);
  }

  // 2. Fall back to any cached Playwright Chromium revision on the machine
  const cachedPath = findCachedPlaywrightChromium();
  if (cachedPath) {
    return chromium.launch({
      ...baseOpts,
      executablePath: cachedPath,
    });
  }

  // 3. Fall back to system-installed Chrome channel
  try {
    return await chromium.launch({
      ...baseOpts,
      channel: 'chrome',
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not launch Chromium for Physics Anything.\n` +
      `Install Playwright's Chromium binary with:\n\n` +
      `  npx playwright install chromium\n\n` +
      `Original error: ${detail}`
    );
  }
}
