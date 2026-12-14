import { apiRequest } from './client';

const token = () => localStorage.getItem('access_token');

type ListResponse<T> = {
  items: T[];
  next_cursor: string | null;
};

export type SupportMessage = {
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

export type SupportTicket = {
  id: number;
  type: string;
  subject: string | null;
  apartment_id: number | null;
  building_id: number | null;
  request_id: number | null;
  ticket_status: string | null;
  assignee_id: number | null;
  unread: number;
  members: Array<{ user_id: number; name: string | null; last_read_id: number }>;
  last_message: SupportMessage | null;
  rating: { stars: number; comment: string | null } | null;
  created_at: string;
  updated_at: string;
  first_response_at: string | null;
  resolved_at: string | null;
};

export type SupportTemplate = {
  id: number;
  title: string;
  text: string;
};

export type SupportStats = {
  total: number;
  open: number;
  in_progress: number;
  resolved: number;
  avg_first_response_s: number | null;
  avg_resolution_s: number | null;
  avg_rating: number | null;
};

export type SupportCategory = {
  id: number;
  name: string;
};

export function getTickets(
  params: { status?: string; assignee?: string; limit?: number } = {},
) {
  const query = new URLSearchParams({ limit: String(params.limit ?? 100) });

  if (params.status) query.set('status', params.status);
  if (params.assignee) query.set('assignee', params.assignee);

  return apiRequest<ListResponse<SupportTicket>>(`/support/tickets?${query.toString()}`, {
    token: token(),
  });
}

export function getTicketMessages(ticketId: number) {
  return apiRequest<{ items: SupportMessage[]; next_before: number | null }>(
    `/chats/${ticketId}/messages?limit=200`,
    { token: token() },
  );
}

export function sendTicketMessage(ticketId: number, text: string) {
  return apiRequest<SupportMessage>(`/chats/${ticketId}/messages`, {
    method: 'POST',
    body: { text, attachments: [] },
    token: token(),
  });
}

export function takeTicket(ticketId: number) {
  return apiRequest<SupportTicket>(`/support/tickets/${ticketId}/take`, {
    method: 'POST',
    token: token(),
  });
}

export function assignTicket(ticketId: number, userId: number) {
  return apiRequest<SupportTicket>(`/support/tickets/${ticketId}/assign`, {
    method: 'POST',
    body: { user_id: userId },
    token: token(),
  });
}

export function resolveTicket(ticketId: number) {
  return apiRequest<SupportTicket>(`/support/tickets/${ticketId}/resolve`, {
    method: 'POST',
    token: token(),
  });
}

export function ticketToRequest(
  ticketId: number,
  body: { category_id?: number; description?: string },
) {
  return apiRequest<{ id: number }>(`/support/tickets/${ticketId}/to-request`, {
    method: 'POST',
    body,
    token: token(),
  });
}

export function getSupportTemplates() {
  return apiRequest<{ items: SupportTemplate[] }>('/support/templates', {
    token: token(),
  });
}

export function createSupportTemplate(body: { title: string; text: string }) {
  return apiRequest<SupportTemplate>('/support/templates', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function patchSupportTemplate(
  templateId: number,
  body: { title?: string; text?: string },
) {
  return apiRequest<SupportTemplate>(`/support/templates/${templateId}`, {
    method: 'PATCH',
    body,
    token: token(),
  });
}

export function deleteSupportTemplate(templateId: number) {
  return apiRequest<{ ok: boolean }>(`/support/templates/${templateId}`, {
    method: 'DELETE',
    token: token(),
  });
}

export function getSupportStats() {
  return apiRequest<SupportStats>('/support/stats', { token: token() });
}

export function getSupportCategories() {
  return apiRequest<{ items: SupportCategory[] }>('/request-categories', {
    token: token(),
  });
}
