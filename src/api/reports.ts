import { API_BASE_URL, ApiError, apiRequest } from './client';

const token = () => localStorage.getItem('access_token');

type ListResponse<T> = {
  items: T[];
  next_cursor: string | null;
};

export type Announcement = {
  id: number;
  title: string;
  text: string;
  scope: string;
  target_id: number | null;
  priority: string;
  author_id: number;
  created_at: string;
  read: boolean;
};

export type AnnouncementReads = {
  count: number;
  items: Array<{ user_id: number; ts: string }>;
};

export type Building = {
  id: number;
  name: string;
  entrances: Array<{ id: number; number: string }>;
};

export type ChatMessage = {
  id: number;
  chat_id: number;
  author_id: number | null;
  text: string;
  attachments: string[];
  reply_to: number | null;
  system: boolean;
  pinned: boolean;
  deleted: boolean;
  created_at: string;
};

export type HouseChat = {
  chat_id: number;
  id: number;
  type: string;
  subject: string | null;
  building_id: number | null;
  members: Array<{ user_id: number; name: string | null; last_read_id: number }>;
  unread: number;
  created_at: string;
  updated_at: string;
};

export type Resident = {
  id: number;
  login: string;
  name: string;
  phone: string | null;
  role: string;
  is_blocked: boolean;
};

export type MeterPoint = {
  ts: string;
  total: number;
  usage: number | null;
};

export type MeterSeries = {
  apartment_id: number;
  kind: string;
  points: MeterPoint[];
};

export type Apartment = {
  id: number;
  number: string;
  building_id: number;
  entrance_id: number | null;
  is_virtual: boolean;
  balance: number;
};

export type Analytics = {
  period_days: number;
  requests: {
    total: number;
    by_status: Record<string, number>;
    avg_resolution_hours: number | null;
  };
  alarms: number;
  water_m3: number;
};

export function getAnnouncements(limit = 50) {
  return apiRequest<ListResponse<Announcement>>(`/announcements?limit=${limit}`, {
    token: token(),
  });
}

export function createAnnouncement(body: {
  title: string;
  text: string;
  scope: string;
  target_id?: number;
  priority: string;
}) {
  return apiRequest<Announcement>('/announcements', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function getAnnouncementReads(id: number) {
  return apiRequest<AnnouncementReads>(`/announcements/${id}/reads`, {
    token: token(),
  });
}

export function getBuildings() {
  return apiRequest<ListResponse<Building>>('/buildings', { token: token() });
}

export function getHouseChat(buildingId: number) {
  return apiRequest<HouseChat>(`/buildings/${buildingId}/chat`, { token: token() });
}

export function getChatMessages(chatId: number, limit = 100) {
  return apiRequest<{ items: ChatMessage[]; next_before: number | null }>(
    `/chats/${chatId}/messages?limit=${limit}`,
    { token: token() },
  );
}

export function pinMessage(chatId: number, messageId: number) {
  return apiRequest<ChatMessage>(`/chats/${chatId}/messages/${messageId}/pin`, {
    method: 'POST',
    token: token(),
  });
}

export function deleteMessage(chatId: number, messageId: number) {
  return apiRequest<{ ok: boolean }>(`/chats/${chatId}/messages/${messageId}`, {
    method: 'DELETE',
    token: token(),
  });
}

export function muteResident(chatId: number, userId: number, until: string) {
  return apiRequest<{ ok: boolean; until: string }>(`/chats/${chatId}/mutes`, {
    method: 'POST',
    body: { user_id: userId, until },
    token: token(),
  });
}

export function unmuteResident(chatId: number, userId: number) {
  return apiRequest<{ ok: boolean }>(`/chats/${chatId}/mutes/${userId}`, {
    method: 'DELETE',
    token: token(),
  });
}

export function getResidents() {
  return apiRequest<ListResponse<Resident>>('/users?role=resident&limit=100', {
    token: token(),
  });
}

export function getApartments() {
  return apiRequest<ListResponse<Apartment>>('/apartments?limit=100', {
    token: token(),
  });
}

export function getMeterReadings(params: {
  frm?: string;
  to?: string;
  bucket?: string;
  apartmentId?: number;
}) {
  const query = new URLSearchParams();

  if (params.frm) query.set('from', params.frm);
  if (params.to) query.set('to', params.to);
  if (params.bucket) query.set('bucket', params.bucket);
  if (params.apartmentId) query.set('apartment_id', String(params.apartmentId));

  return apiRequest<{ bucket: string; items: MeterSeries[] }>(
    `/meters/readings?${query.toString()}`,
    { token: token() },
  );
}

export async function downloadMetersCsv(params: {
  frm?: string;
  to?: string;
  bucket?: string;
  apartmentId?: number;
}) {
  const query = new URLSearchParams();

  if (params.frm) query.set('from', params.frm);
  if (params.to) query.set('to', params.to);
  if (params.bucket) query.set('bucket', params.bucket);
  if (params.apartmentId) query.set('apartment_id', String(params.apartmentId));

  const headers: Record<string, string> = {};
  const accessToken = token();
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${API_BASE_URL}/meters/export.csv?${query.toString()}`, {
    headers,
  });

  if (!response.ok) {
    throw new ApiError(`Не удалось скачать CSV (${response.status})`, response.status);
  }

  return response.blob();
}

export function getAnalytics(days: number) {
  return apiRequest<Analytics>(`/analytics/summary?days=${days}`, { token: token() });
}
