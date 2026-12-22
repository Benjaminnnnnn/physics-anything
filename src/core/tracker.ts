import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ImprovementStatus,
  InspectionResult,
  SiteAuditResult,
  TrackedImprovement,
} from './types.js';
import { getGuidelineById, mapDefectToGuidelineId } from './guidelines.js';

const STORE_DIR = '.physics-anything';
const STORE_FILE = 'improvements.json';

interface TrackerStore {
  schemaVersion: '1.0.0';
  updatedAt: string;
  items: TrackedImprovement[];
}

function getStorePath(cwd = process.cwd()): string {
  return path.join(cwd, STORE_DIR, STORE_FILE);
}

async function readStore(cwd = process.cwd()): Promise<TrackerStore> {
  try {
    const raw = await fs.readFile(getStorePath(cwd), 'utf8');
    const parsed = JSON.parse(raw) as TrackerStore;
    if (Array.isArray(parsed.items)) return parsed;
  } catch {
    // Store not created yet
  }
  return {
    schemaVersion: '1.0.0',
    updatedAt: new Date().toISOString(),
    items: [],
  };
}

async function writeStore(store: TrackerStore, cwd = process.cwd()): Promise<void> {
  store.updatedAt = new Date().toISOString();
  const filePath = getStorePath(cwd);
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Gracefully skip persistence if workspace is read-only
  }
}

function makeStableId(url: string, sceneLabel: string, selector: string, defectCode: string): string {
  const cleanUrl = url.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 28);
  const cleanSel = selector.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 26) || 'doc';
  const cleanScene = sceneLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 16) || 'page';
  return `${cleanUrl}__${cleanScene}__${cleanSel}__${defectCode.toLowerCase()}`;
}

export async function recordImprovementsFromSiteAudit(
  audit: SiteAuditResult,
  cwd = process.cwd()
): Promise<TrackedImprovement[]> {
  const store = await readStore(cwd);
  const byId = new Map(store.items.map((item) => [item.id, item]));
  const now = new Date().toISOString();
  const seenIds = new Set<string>();

  for (const layer of audit.layers) {
    if (!layer.defectCode || layer.severity === 'clean') continue;
    const id = makeStableId(audit.url, layer.sceneLabel, layer.selector, layer.defectCode);
    seenIds.add(id);
    const existing = byId.get(id);
    const guideline = getGuidelineById(layer.guidelineId);

    if (existing) {
      // If previously marked fixed/verified but re-appeared in audit, re-open it
      const nextStatus: ImprovementStatus =
        existing.status === 'fixed' || existing.status === 'verified' ? 'open' : existing.status;
      byId.set(id, {
        ...existing,
        status: nextStatus,
        severity: layer.severity,
        plainWhy: layer.plainWhy,
        fixHint: layer.fixHint,
        updatedAt: now,
      });
    } else {
      byId.set(id, {
        id,
        url: audit.url,
        sceneLabel: layer.sceneLabel,
        layerName: layer.name,
        selector: layer.selector,
        defectCode: layer.defectCode,
        severity: layer.severity,
        guidelineId: guideline.id,
        title: `${layer.name}: ${guideline.shortTag}`,
        plainWhy: layer.plainWhy,
        fixHint: layer.fixHint,
        status: 'open',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Auto-verify previously open/fixed items for this URL that no longer reproduce!
  for (const [id, item] of byId.entries()) {
    if (item.url === audit.url && !seenIds.has(id) && (item.status === 'open' || item.status === 'in_progress' || item.status === 'fixed')) {
      byId.set(id, {
        ...item,
        status: 'verified',
        verifiedAt: now,
        updatedAt: now,
      });
    }
  }

  store.items = Array.from(byId.values());
  await writeStore(store, cwd);
  return store.items.filter((i) => i.url === audit.url);
}

export async function recordImprovementsFromInspection(
  result: InspectionResult,
  cwd = process.cwd()
): Promise<TrackedImprovement[]> {
  const store = await readStore(cwd);
  const byId = new Map(store.items.map((item) => [item.id, item]));
  const now = new Date().toISOString();

  for (const d of result.defects) {
    const selector = d.selector ?? d.code;
    const id = makeStableId(result.meta.url, result.meta.label, selector, d.code);
    const guidelineId = mapDefectToGuidelineId(d.code);
    const guideline = getGuidelineById(guidelineId);
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, {
        id,
        url: result.meta.url,
        sceneLabel: result.meta.label,
        layerName: selector,
        selector,
        defectCode: d.code,
        severity: d.severity,
        guidelineId,
        title: d.title,
        plainWhy: guideline.plainExplanation,
        fixHint: d.fixHint,
        status: 'open',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  store.items = Array.from(byId.values());
  await writeStore(store, cwd);
  return store.items.filter((i) => i.url === result.meta.url);
}

export async function listImprovements(
  filter?: { url?: string; status?: ImprovementStatus },
  cwd = process.cwd()
): Promise<TrackedImprovement[]> {
  const store = await readStore(cwd);
  return store.items.filter((item) => {
    if (filter?.url && item.url !== filter.url) return false;
    if (filter?.status && item.status !== filter.status) return false;
    return true;
  });
}

export async function markImprovement(
  id: string,
  status: ImprovementStatus,
  note?: string,
  cwd = process.cwd()
): Promise<TrackedImprovement | null> {
  const store = await readStore(cwd);
  const idx = store.items.findIndex((i) => i.id === id || i.selector === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated: TrackedImprovement = {
    ...store.items[idx],
    status,
    note: note !== undefined ? note : store.items[idx].note,
    updatedAt: now,
    verifiedAt: status === 'verified' ? now : store.items[idx].verifiedAt,
  };
  store.items[idx] = updated;
  await writeStore(store, cwd);
  return updated;
}

export async function getImprovementSummary(
  url?: string,
  cwd = process.cwd()
): Promise<{
  total: number;
  open: number;
  inProgress: number;
  fixed: number;
  verified: number;
  wontFix: number;
  items: TrackedImprovement[];
}> {
  const items = await listImprovements(url ? { url } : undefined, cwd);
  return {
    total: items.length,
    open: items.filter((i) => i.status === 'open').length,
    inProgress: items.filter((i) => i.status === 'in_progress').length,
    fixed: items.filter((i) => i.status === 'fixed').length,
    verified: items.filter((i) => i.status === 'verified').length,
    wontFix: items.filter((i) => i.status === 'wont_fix').length,
    items,
  };
}
