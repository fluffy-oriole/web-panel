import { apiRequest } from './client';

export type Device = {
  id: string;
  zone: string;
  type: string;
  name: string;
  board_id: string;
  apartment_id: number | null;
  room_id: number | null;
  online: boolean;
  state: Record<string, unknown>;
  last_seen: string | null;
};

export type Alarm = {
  id: number;
  type: string;
  level: string;
  zone: string;
  device_id: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
};

export type Board = {
  id: string;
  online: boolean;
  fw: string;
  ip: string;
  rssi: number;
  uptime: number;
  last_seen: string | null;
};

export type Summary = {
  period_days: number;
  requests: {
    total: number;
    by_status: Record<string, number>;
    avg_resolution_hours: number | null;
  };
  alarms: number;
  water_m3: number;
};

export type WaterState = {
  devices: Device[];
  alarms: Alarm[];
};

export type WaterHistory = {
  bar: Array<{ ts: string; avg: number }>;
  lpm: Array<{ ts: string; avg: number }>;
};

export type DistrictState = {
  entrance: Device[];
  gate: Device[];
  parking: Device[];
  yard: Device[];
  water: Device[];
  parking_spots: Array<{ id: string; type: string; occupied: boolean }>;
  parking_free: number;
  gateway: Record<string, unknown>;
};

export type Weather = {
  state: Record<string, unknown>;
  ts: string;
};

export type Lighting = {
  mode: string;
  schedule: { on: string; off: string };
  night_saving: boolean;
};

export type Debtors = {
  items: Array<{
    apartment_id: number;
    number: string;
    debt: number;
    residents: string[];
  }>;
};

export type CommandResult = {
  command_id: string;
  status: string;
};

export type ParkingStats = {
  bucket: string;
  points: Array<{
    ts: string;
    occupancy: number | null;
    occupied_est: number | null;
    total: number;
  }>;
};

type List<T> = {
  items: T[];
  next_cursor: string | null;
};

const token = () => localStorage.getItem('access_token');

export function getSummary() {
  return apiRequest<Summary>('/analytics/summary?days=30', { token: token() });
}

export function getActiveAlarms() {
  return apiRequest<List<Alarm>>('/alarms?status=active&limit=10', { token: token() });
}

export function getWaterState() {
  return apiRequest<WaterState>('/water/state', { token: token() });
}

export function getWaterHistory() {
  return apiRequest<WaterHistory>('/water/history?bucket=hour', { token: token() });
}

export function getDevices() {
  return apiRequest<List<Device>>('/devices?limit=100', { token: token() });
}

export function getBoards() {
  return apiRequest<List<Board>>('/boards', { token: token() });
}

export function getDistrictState() {
  return apiRequest<DistrictState>('/district/state', { token: token() });
}

export function getWeather() {
  return apiRequest<Weather>('/yard/weather', { token: token() });
}

export function getBins() {
  return apiRequest<List<Device>>('/yard/bins', { token: token() });
}

export function getLighting() {
  return apiRequest<Lighting>('/yard/lighting', { token: token() });
}

export type LightingPatch = {
  mode: 'auto' | 'manual' | 'schedule';
  schedule?: { on: string; off: string };
  night_saving?: boolean;
};

export function putLighting(body: LightingPatch) {
  return apiRequest<Lighting>('/yard/lighting', {
    method: 'PUT',
    body,
    token: token(),
  });
}

export type Threshold = {
  metric: string;
  warning: number | null;
  critical: number | null;
  direction?: string | null;
};

export type ServiceRequest = {
  id: number;
  description: string | null;
  status: string;
  category_id?: number | null;
  apartment_id?: number | null;
  assignee_id?: number | null;
  deadline?: string | null;
  created_at: string;
  closed_at?: string | null;
};

export type RequestsResponse = {
  items: ServiceRequest[];
  next_cursor: string | null;
};

export function getRequests(params: { status?: string; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  qs.set('limit', String(params.limit ?? 50));
  return apiRequest<RequestsResponse>(`/requests?${qs.toString()}`, { token: token() });
}

export type ThresholdsResponse = { items: Threshold[] };

export function getThresholds() {
  return apiRequest<{ items: Threshold[] }>('/thresholds', { token: token() });
}

export function getDebtors() {
  return apiRequest<Debtors>('/billing/debtors', { token: token() });
}

export function getParkingStats() {
  return apiRequest<ParkingStats>('/parking/stats?bucket=hour', { token: token() });
}

export function getSocketUrl() {
  const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
  const accessToken = localStorage.getItem('access_token') ?? '';

  if (base.startsWith('http')) {
    return `${base.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(accessToken)}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.host}${base}/ws?token=${encodeURIComponent(accessToken)}`;
}

export function setPump(on: boolean, power?: number) {
  const body: { on: boolean; power?: number } = { on };
  if (power !== undefined) {
    body.power = power;
  }
  return apiRequest<CommandResult>('/water/pump', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function setValve(open: boolean) {
  return apiRequest<CommandResult>('/water/valve', {
    method: 'POST',
    body: { open },
    token: token(),
  });
}
