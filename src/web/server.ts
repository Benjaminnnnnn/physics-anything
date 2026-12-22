import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import type { ActionStep, DefectCode, ImprovementStatus } from '../core/types.js';
import { launchChromium } from '../core/browser.js';
import { buildComparisonResult, runInspectionWithBrowser } from '../core/inspector.js';
import { extractMotionWithBrowser } from '../core/extractor.js';
import { auditSiteWithBrowser, discoverSiteContext } from '../core/site-auditor.js';
import { queryMotionGuidelines } from '../core/guidelines.js';
import {
  getMotionGuidelineById,
  loadAllMotionGuidelines,
  searchMotionGuidelines,
} from '../core/guidance-registry.js';
import { probeInterruptibility } from '../core/interruptibility.js';
import { validateInspectionUrl } from '../core/security.js';
import { getImprovementSummary, markImprovement } from '../core/tracker.js';
import { selectRepresentativeFrames } from '../artifacts/contact-sheet.js';
import { renderDemoAppHtml } from '../demo/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = path.resolve(__dirname, '../web-ui');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

async function tryServeWebAsset(res: http.ServerResponse, pathname: string): Promise<boolean> {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(WEB_DIST_DIR, rel);
  if (!resolved.startsWith(WEB_DIST_DIR)) return false;

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) return false;
    const ext = path.extname(resolved).toLowerCase();
    const content = await fs.readFile(resolved);
    res.writeHead(200, {
      'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
    });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

export interface WebStudioHandle {
  port: number;
  url: string;
  close: () => Promise<void>;
}

export interface DiscoveredTrigger {
  label: string;
  selector: string;
  tag: string;
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1_000_000) throw new Error('Request payload too large');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function normalizeUrl(raw: string, baseOrigin: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('URL is required');
  if (trimmed.startsWith('/')) return `${baseOrigin}${trimmed}`;
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function buildActionsFromInput(body: Record<string, unknown>): {
  actions: ActionStep[];
  closeActions?: ActionStep[];
} {
  const actions: ActionStep[] = [];
  const click = typeof body.click === 'string' ? body.click.trim() : '';
  const hover = typeof body.hover === 'string' ? body.hover.trim() : '';
  const closeClick = typeof body.closeClick === 'string' ? body.closeClick.trim() : '';

  if (Array.isArray(body.actions) && body.actions.length > 0) {
    return {
      actions: body.actions as ActionStep[],
      closeActions: closeClick ? [{ type: 'click', selector: closeClick }] : undefined,
    };
  }
  if (click) actions.push({ type: 'click', selector: click });
  if (hover) actions.push({ type: 'hover', selector: hover });

  return {
    actions,
    closeActions: closeClick ? [{ type: 'click', selector: closeClick }] : undefined,
  };
}

async function discoverInteractiveTriggers(
  browser: Browser,
  url: string
): Promise<DiscoveredTrigger[]> {
  const ctx = await discoverSiteContext(browser, url, { width: 1280, height: 720 });
  return ctx.triggers.map(({ label, selector, tag }) => ({ label, selector, tag }));
}

export async function startWebStudioServer(port = 4190): Promise<WebStudioHandle> {
  const server = http.createServer(async (req, res) => {
    const addr = server.address() as AddressInfo | null;
    const baseOrigin = `http://127.0.0.1:${addr?.port ?? port}`;
    const reqUrl = new URL(req.url ?? '/', baseOrigin);

    try {
      if (req.method === 'GET' && reqUrl.pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'physics-anything-web' });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/demo') {
        const mode = reqUrl.searchParams.get('mode') === 'fixed' ? 'fixed' : 'broken';
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(renderDemoAppHtml(mode));
        return;
      }

      if (req.method === 'GET' && !reqUrl.pathname.startsWith('/api/')) {
        if (await tryServeWebAsset(res, reqUrl.pathname)) return;
        // SPA fallback to index.html
        if (await tryServeWebAsset(res, '/index.html')) return;
        sendJson(res, 503, { error: 'React web bundle not found. Run `npm run build` first.' });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/api/guidelines') {
        const topic = reqUrl.searchParams.get('topic') || undefined;
        const defectCode = (reqUrl.searchParams.get('defectCode') || undefined) as DefectCode | undefined;
        const componentType = reqUrl.searchParams.get('componentType') || undefined;
        const search = reqUrl.searchParams.get('search') || undefined;
        const ruleId = reqUrl.searchParams.get('rule') || undefined;

        if (ruleId) {
          const rule = getMotionGuidelineById(ruleId);
          if (!rule) {
            sendJson(res, 404, { error: `Rule "${ruleId}" not found` });
            return;
          }
          sendJson(res, 200, { rule });
          return;
        }

        const base = queryMotionGuidelines({ topic, defectCode, componentType });
        const allRules = loadAllMotionGuidelines();
        const rules = search
          ? searchMotionGuidelines({ query: search, limit: 20 })
              .map((m) => getMotionGuidelineById(m.id))
              .filter(Boolean)
          : allRules;

        sendJson(res, 200, {
          ...base,
          rules,
          ruleCount: allRules.length,
        });
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/test-interrupt') {
        const body = await readJsonBody(req);
        const targetUrl = normalizeUrl(String(body.url ?? '/demo?mode=broken'), baseOrigin);
        validateInspectionUrl(targetUrl);
        const triggerSelector = String(body.triggerSelector ?? '#open-drawer-btn').trim();
        const reverseSelector = String(body.reverseSelector ?? triggerSelector).trim();
        const targetSelector = String(body.targetSelector ?? '#inspector-drawer').trim();
        const expectedDurationMs = Number(body.expectedDurationMs ?? 300);

        const browser = await launchChromium();
        try {
          const evidence = await probeInterruptibility(browser, {
            url: targetUrl,
            openActions: [{ type: 'click', selector: triggerSelector }],
            reverseActions: [{ type: 'click', selector: reverseSelector }],
            targetSelector,
            triggerSelector,
            expectedDurationMs,
          });
          sendJson(res, 200, { evidence });
        } finally {
          await browser.close();
        }
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/api/improvements') {
        const urlFilter = reqUrl.searchParams.get('url') || undefined;
        const summary = await getImprovementSummary(urlFilter);
        sendJson(res, 200, summary);
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/improvements/mark') {
        const body = await readJsonBody(req);
        const id = String(body.id ?? '').trim();
        const status = String(body.status ?? 'fixed') as ImprovementStatus;
        const note = typeof body.note === 'string' ? body.note : undefined;
        if (!id) {
          sendJson(res, 400, { error: 'id is required' });
          return;
        }
        const updated = await markImprovement(id, status, note);
        if (!updated) {
          sendJson(res, 404, { error: `No tracked improvement found for "${id}"` });
          return;
        }
        sendJson(res, 200, updated);
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/audit-site') {
        const body = await readJsonBody(req);
        const targetUrl = normalizeUrl(String(body.url ?? ''), baseOrigin);
        validateInspectionUrl(targetUrl);
        const focusSelector = typeof body.focusSelector === 'string' && body.focusSelector.trim()
          ? body.focusSelector.trim()
          : undefined;
        const maxInteractions = Math.min(5, Math.max(0, Number(body.maxInteractions ?? 3)));
        const includeScroll = body.includeScroll !== false;
        const checkReducedMotion = body.checkReducedMotion !== false;

        const browser = await launchChromium();
        try {
          const audit = await auditSiteWithBrowser(browser, {
            url: targetUrl,
            focusSelector,
            maxInteractions,
            includeScroll,
            checkReducedMotion,
            trackImprovements: true,
          });
          const improvements = await getImprovementSummary(targetUrl);
          sendJson(res, 200, { audit, improvements });
        } finally {
          await browser.close();
        }
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/inspect') {
        const body = await readJsonBody(req);
        const targetUrl = normalizeUrl(String(body.url ?? ''), baseOrigin);
        let { actions, closeActions } = buildActionsFromInput(body);
        const durationMs = Math.min(5000, Math.max(300, Number(body.durationMs ?? 1050)));
        const checkReducedMotion = body.checkReducedMotion !== false;

        const browser = await launchChromium();
        try {
          const discoveredTriggers = await discoverInteractiveTriggers(browser, targetUrl);
          // If no selector was specified, auto-trigger the first discovered interactive control (or scroll)
          if (actions.length === 0 && discoveredTriggers.length > 0) {
            actions = [{ type: 'click', selector: discoveredTriggers[0].selector }];
          }

          const run = await runInspectionWithBrowser(browser, {
            url: targetUrl,
            actions,
            closeActions,
            label: typeof body.label === 'string' && body.label ? body.label : new URL(targetUrl).hostname,
            durationMs,
            checkReducedMotion,
            generateArtifacts: true,
          });
          const frames = selectRepresentativeFrames(run.capturedFrames, 20);
          sendJson(res, 200, {
            result: run.result,
            frames,
            discoveredTriggers,
            usedSelector: actions[0]?.selector ?? null,
          });
        } finally {
          await browser.close();
        }
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/compare') {
        const body = await readJsonBody(req);
        const useDemo = Boolean(body.demo);
        const beforeUrl = useDemo
          ? `${baseOrigin}/demo?mode=broken`
          : normalizeUrl(String(body.beforeUrl ?? ''), baseOrigin);
        const afterUrl = useDemo
          ? `${baseOrigin}/demo?mode=fixed`
          : normalizeUrl(String(body.afterUrl ?? ''), baseOrigin);
        const { actions, closeActions } = useDemo
          ? {
              actions: [{ type: 'click' as const, selector: '#open-drawer-btn' }],
              closeActions: [{ type: 'click' as const, selector: '#close-drawer-btn' }],
            }
          : buildActionsFromInput(body);
        const durationMs = Math.min(5000, Math.max(300, Number(body.durationMs ?? 1050)));
        const checkReducedMotion = body.checkReducedMotion !== false;

        const browser = await launchChromium();
        try {
          const beforeRun = await runInspectionWithBrowser(browser, {
            url: beforeUrl,
            actions,
            closeActions,
            label: useDemo ? 'broken' : 'before',
            durationMs,
            checkReducedMotion,
            generateArtifacts: true,
          });
          const afterRun = await runInspectionWithBrowser(browser, {
            url: afterUrl,
            actions,
            closeActions,
            label: useDemo ? 'fixed' : 'after',
            durationMs,
            checkReducedMotion,
            generateArtifacts: true,
          });
          const comparison = buildComparisonResult(beforeRun.result, afterRun.result);
          sendJson(res, 200, {
            comparison,
            beforeFrames: selectRepresentativeFrames(beforeRun.capturedFrames, 20),
            afterFrames: selectRepresentativeFrames(afterRun.capturedFrames, 20),
          });
        } finally {
          await browser.close();
        }
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/api/extract') {
        const body = await readJsonBody(req);
        const useDemo = Boolean(body.demo);
        const targetUrl = useDemo
          ? `${baseOrigin}/demo?mode=fixed`
          : normalizeUrl(String(body.url ?? ''), baseOrigin);
        validateInspectionUrl(targetUrl);
        let { actions } = useDemo
          ? { actions: [{ type: 'click' as const, selector: '#open-drawer-btn' }] }
          : buildActionsFromInput(body);
        const durationMs = Math.min(5000, Math.max(300, Number(body.durationMs ?? 1150)));

        const browser = await launchChromium();
        try {
          const discoveredTriggers = useDemo ? [] : await discoverInteractiveTriggers(browser, targetUrl);
          if (actions.length === 0 && discoveredTriggers.length > 0) {
            actions = [{ type: 'click', selector: discoveredTriggers[0].selector }];
          }
          const { spec, visuals } = await extractMotionWithBrowser(browser, {
            url: targetUrl,
            actions,
            durationMs,
            generateArtifacts: true,
          });
          sendJson(res, 200, {
            spec,
            visuals,
            discoveredTriggers,
            usedSelector: actions[0]?.selector ?? null,
          });
        } finally {
          await browser.close();
        }
        return;
      }

      sendJson(res, 404, { error: `Not found: ${reqUrl.pathname}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { error: message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const bound = server.address() as AddressInfo;
  return {
    port: bound.port,
    url: `http://127.0.0.1:${bound.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
