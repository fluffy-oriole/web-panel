import { apiRequest } from './client';

export type User = {
  id: number;
  login: string;
  name: string;
  phone: string | null;
  role: string;
  is_blocked: boolean;
  avatar_id: string | null;
  created_at: string;
};

export type Building = {
  id: number;
  name: string;
  entrances: Array<{ id: number; number: string }>;
};

export type Incident = {
  id: number;
  title: string;
  description: string | null;
  building_id: number | null;
  level: string;
  status: string;
  assignee_id: number | null;
  deadline: string | null;
  alarm_id: number | null;
  created_at: string;
  resolved_at: string | null;
};

export type IncidentAlarm = {
  id: number;
  type: string;
  level: string;
  zone: string;
  device_id: string | null;
  status: string;
  created_at: string;
};

export type IncidentComment = {
  id: number;
  user_id: number;
  text: string;
  photo_id: string | null;
  created_at: string;
};

export type IncidentDetail = Incident & {
  comments: IncidentComment[];
  alarms: IncidentAlarm[];
};

export type RequestItem = {
  id: number;
  category_id: number;
  category: string | null;
  apartment_id: number | null;
  description: string;
  status: string;
  assignee_id: number | null;
  deadline: string | null;
  chat_id: number | null;
  created_by: number | null;
  created_at: string;
  closed_at: string | null;
  rating: { stars: number; comment: string | null } | null;
  photos: Array<{ file_id: string; kind: string }>;
};

export type RequestHistoryItem = {
  status: string;
  user_id: number | null;
  ts: string;
};

export type RequestDetail = RequestItem & {
  history: RequestHistoryItem[];
};

export type RequestCategory = {
  id: number;
  name: string;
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

export type IncidentPatch = {
  title?: string;
  description?: string;
  status?: string;
  assignee_id?: number;
  deadline?: string;
};

export type RequestPatch = {
  status?: string;
  assignee_id?: number;
  deadline?: string;
};

type List<T> = {
  items: T[];
  next_cursor: string | null;
};

const token = () => localStorage.getItem('access_token');

export function getIncidents() {
  return apiRequest<List<Incident>>('/incidents?limit=100', { token: token() });
}

export function getIncident(id: number) {
  return apiRequest<IncidentDetail>(`/incidents/${id}`, { token: token() });
}

export function createIncident(body: {
  title: string;
  description?: string;
  building_id?: number;
  level?: string;
}) {
  return apiRequest<IncidentDetail>('/incidents', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function patchIncident(id: number, body: IncidentPatch) {
  return apiRequest<Incident>(`/incidents/${id}`, {
    method: 'PATCH',
    body,
    token: token(),
  });
}

export function addIncidentComment(id: number, text: string) {
  return apiRequest<IncidentDetail>(`/incidents/${id}/comments`, {
    method: 'POST',
    body: { text },
    token: token(),
  });
}

export function notifyIncident(id: number, text: string) {
  return apiRequest<{ sent: number }>(`/incidents/${id}/notify`, {
    method: 'POST',
    body: { text },
    token: token(),
  });
}

export function getRequests() {
  return apiRequest<List<RequestItem>>('/requests?limit=100', { token: token() });
}

export function getRequest(id: number) {
  return apiRequest<RequestDetail>(`/requests/${id}`, { token: token() });
}

export function patchRequest(id: number, body: RequestPatch) {
  return apiRequest<RequestDetail>(`/requests/${id}`, {
    method: 'PATCH',
    body,
    token: token(),
  });
}

export function getRequestCategories() {
  return apiRequest<List<RequestCategory>>('/request-categories', { token: token() });
}

export function getUsers() {
  return apiRequest<List<User>>('/users?limit=100', { token: token() });
}

export function getBuildings() {
  return apiRequest<List<Building>>('/buildings', { token: token() });
}

export function getChatMessages(chatId: number) {
  return apiRequest<List<ChatMessage>>(`/chats/${chatId}/messages`, { token: token() });
}

export function sendChatMessage(chatId: number, text: string) {
  return apiRequest<ChatMessage>(`/chats/${chatId}/messages`, {
    method: 'POST',
    body: { text, attachments: [] },
    token: token(),
  });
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
