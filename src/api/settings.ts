import { apiRequest } from './client';

const token = () => localStorage.getItem('access_token');

export type Threshold = {
  metric: string;
  warning: number;
  critical: number;
  direction: string;
};

export type Lighting = {
  mode: string;
  schedule: { on: string; off: string };
  night_saving: boolean;
};

export type SupportSettings = {
  work_from: string;
  work_to: string;
  tz: string;
  auto_reply: string;
  auto_assign: boolean;
};

export type AuditItem = {
  id: number;
  user_id: number | null;
  action: string;
  details: unknown;
  ip: string | null;
  ts: string;
};

export type SettingsUser = {
  id: number;
  login: string;
  name: string;
  role: string;
};

export type Bin = {
  id: string;
  name: string;
  online: boolean;
  state: Record<string, unknown>;
  last_seen: string | null;
};

type ListResponse<T> = {
  items: T[];
  next_cursor: string | null;
};

export function getThresholds() {
  return apiRequest<{ items: Threshold[] }>('/thresholds', { token: token() });
}

export function putThreshold(
  metric: string,
  body: { warning: number; critical: number; direction: string },
) {
  return apiRequest<Threshold>(`/thresholds/${encodeURIComponent(metric)}`, {
    method: 'PUT',
    body,
    token: token(),
  });
}

export function getLighting() {
  return apiRequest<Lighting>('/yard/lighting', { token: token() });
}

export function putLighting(body: {
  mode: string;
  schedule: { on: string; off: string };
  night_saving: boolean;
}) {
  return apiRequest<Lighting>('/yard/lighting', {
    method: 'PUT',
    body,
    token: token(),
  });
}

export function getSupportSettings() {
  return apiRequest<SupportSettings>('/support/settings', { token: token() });
}

export function putSupportSettings(body: SupportSettings) {
  return apiRequest<SupportSettings>('/support/settings', {
    method: 'PUT',
    body,
    token: token(),
  });
}

export function getAudit(params: {
  user_id?: number;
  action?: string;
  frm?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}) {
  const query = new URLSearchParams();

  if (params.user_id) query.set('user_id', String(params.user_id));
  if (params.action) query.set('action', params.action);
  if (params.frm) query.set('frm', params.frm);
  if (params.to) query.set('to', params.to);
  if (params.limit) query.set('limit', String(params.limit));
  if (params.cursor) query.set('cursor', params.cursor);

  return apiRequest<ListResponse<AuditItem>>(`/audit?${query.toString()}`, {
    token: token(),
  });
}

export function getUsers() {
  return apiRequest<ListResponse<SettingsUser>>('/users?limit=100', { token: token() });
}

export function getBins() {
  return apiRequest<ListResponse<Bin>>('/yard/bins', { token: token() });
}

export function markBinEmptied(deviceId: string) {
  return apiRequest<{ ok: boolean }>(
    `/yard/bins/${encodeURIComponent(deviceId)}/emptied`,
    { method: 'POST', token: token() },
  );
}
