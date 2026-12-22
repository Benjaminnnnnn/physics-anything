import type {
  ApiCompareResponse,
  ApiExtractResponse,
  ApiGuidelinesResponse,
  ApiInspectResponse,
  ApiSiteAuditResponse,
  ImprovementStatus,
  InterruptibilityEvidence,
  TrackedImprovement,
} from '../types/studio';

async function postJson<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function getJson<T>(endpoint: string): Promise<T> {
  const res = await fetch(endpoint);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function apiAuditSite(params: {
  url: string;
  focusSelector?: string;
  maxInteractions?: number;
  includeScroll?: boolean;
  checkReducedMotion?: boolean;
}): Promise<ApiSiteAuditResponse> {
  return postJson<ApiSiteAuditResponse>('/api/audit-site', params);
}

export function apiInspectUrl(params: {
  url: string;
  click?: string;
  checkReducedMotion?: boolean;
}): Promise<ApiInspectResponse> {
  return postJson<ApiInspectResponse>('/api/inspect', params);
}

export function apiCompareDemo(): Promise<ApiCompareResponse> {
  return postJson<ApiCompareResponse>('/api/compare', { demo: true });
}

export function apiExtractUrl(params: {
  url: string;
  click?: string;
}): Promise<ApiExtractResponse> {
  return postJson<ApiExtractResponse>('/api/extract', params);
}

export function apiGetGuidelines(): Promise<ApiGuidelinesResponse> {
  return getJson<ApiGuidelinesResponse>('/api/guidelines');
}

export function apiMarkImprovement(params: {
  id: string;
  status: ImprovementStatus;
  note?: string;
}): Promise<TrackedImprovement> {
  return postJson<TrackedImprovement>('/api/improvements/mark', params);
}

export function apiTestInterrupt(params: {
  url: string;
  triggerSelector?: string;
  reverseSelector?: string;
  targetSelector?: string;
  expectedDurationMs?: number;
}): Promise<{ evidence: InterruptibilityEvidence }> {
  return postJson<{ evidence: InterruptibilityEvidence }>('/api/test-interrupt', params);
}
