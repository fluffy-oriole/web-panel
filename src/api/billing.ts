import { API_BASE_URL, apiRequest } from './client';

const token = () => localStorage.getItem('access_token');

type ListResponse<T> = {
  items: T[];
  next_cursor: string | null;
};

export type InvoiceItem = {
  name: string;
  quantity: number;
  unit: string;
  price: number;
  amount: number;
};

export type Invoice = {
  id: number;
  apartment_id: number;
  period: string;
  amount: number;
  items: InvoiceItem[];
  status: string;
  created_at: string;
  paid_at: string | null;
};

export type Payment = {
  payment_id: number;
  invoice_id: number;
  apartment_id: number;
  amount: number;
  status: string;
  provider: string;
  receipt_url: string;
  created_at: string;
};

export type Tariffs = {
  water: number;
  power: number;
  maintenance: number;
  garbage: number;
};

export type Debtor = {
  apartment_id: number;
  number: string;
  debt: number;
  residents: string[];
};

export function getInvoices(
  params: {
    limit?: number;
    cursor?: string | null;
    apartment_id?: number;
    status?: string;
    period?: string;
  } = {},
) {
  const query = new URLSearchParams({ limit: String(params.limit ?? 200) });

  if (params.cursor) query.set('cursor', params.cursor);
  if (params.apartment_id) query.set('apartment_id', String(params.apartment_id));
  if (params.status) query.set('status', params.status);
  if (params.period) query.set('period', params.period);

  return apiRequest<ListResponse<Invoice>>(`/invoices?${query.toString()}`, {
    token: token(),
  });
}

export function getPayments(params: { limit?: number; cursor?: string | null } = {}) {
  const query = new URLSearchParams({ limit: String(params.limit ?? 200) });
  if (params.cursor) query.set('cursor', params.cursor);

  return apiRequest<ListResponse<Payment>>(`/payments?${query.toString()}`, {
    token: token(),
  });
}

export function getTariffs() {
  return apiRequest<Tariffs>('/billing/tariffs', { token: token() });
}

export function updateTariffs(body: Tariffs) {
  return apiRequest<Tariffs>('/billing/tariffs', {
    method: 'PUT',
    body,
    token: token(),
  });
}

export function generateInvoices(period: string) {
  return apiRequest<{ created: number; invoice_ids: number[] }>(
    '/billing/invoices/generate',
    {
      method: 'POST',
      body: { period },
      token: token(),
    },
  );
}

export function getDebtors() {
  return apiRequest<{ items: Debtor[] }>('/billing/debtors', { token: token() });
}

export function sendInvoiceReminders() {
  return apiRequest<{ sent: number }>('/billing/reminders', {
    method: 'POST',
    token: token(),
  });
}

async function openPdf(path: string) {
  const accessToken = token();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; message?: string }
      | null;
    const message =
      payload?.error?.message ??
      payload?.message ??
      `Не удалось открыть PDF (${response.status})`;
    throw new Error(message);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function openInvoicePdf(invoiceId: number) {
  return openPdf(`/invoices/${invoiceId}/pdf`);
}

export function openReceiptPdf(paymentId: number) {
  return openPdf(`/payments/${paymentId}/receipt`);
}
