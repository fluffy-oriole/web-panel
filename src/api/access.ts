import { apiRequest } from './client';

const token = () => localStorage.getItem('access_token');

type ListResponse<T> = {
  items: T[];
  next_cursor: string | null;
};

export type Account = {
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

export type ApartmentSummary = {
  id: number;
  number: string;
  building_id: number;
  entrance_id: number | null;
  is_virtual: boolean;
  balance: number;
};

export type ApartmentMember = {
  user_id: number;
  name: string;
  role: string;
  permissions: Record<string, boolean>;
};

export type Vehicle = {
  id: number;
  apartment_id: number;
  plate: string;
  brand: string | null;
  last_direction: string | null;
  last_gate_at: string | null;
};

export type ApartmentDetail = ApartmentSummary & {
  residents: ApartmentMember[];
  vehicles: Vehicle[];
  parking_spots: string[];
};

export type AccessKey = {
  id: number;
  uid: string;
  type: string;
  user_id: number | null;
  vehicle_id: number | null;
  status: string;
  created_at: string;
};

export type ParkingSpot = {
  id: string;
  type: string;
  apartment_id: number | null;
  occupied: boolean;
  ev_status: string | null;
};

export type RfidReader = {
  id: string;
  name: string;
  zone: string;
  online: boolean;
};

export type PanelCode = {
  code: string;
  qr_content: string;
  expires_in: number;
};

export function getAccounts(params: { role?: string; q?: string } = {}) {
  const query = new URLSearchParams({ limit: '200' });

  if (params.role) query.set('role', params.role);
  if (params.q) query.set('q', params.q);

  return apiRequest<ListResponse<Account>>(`/users?${query.toString()}`, {
    token: token(),
  });
}

export function createAccount(body: {
  login: string;
  password: string;
  name: string;
  role: string;
  phone?: string;
}) {
  return apiRequest<Account>('/users', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function getBuildings() {
  return apiRequest<ListResponse<Building>>('/buildings', { token: token() });
}

export function getApartments(params: { buildingId?: number; q?: string } = {}) {
  const query = new URLSearchParams({ limit: '200' });

  if (params.buildingId) query.set('building_id', String(params.buildingId));
  if (params.q) query.set('q', params.q);

  return apiRequest<ListResponse<ApartmentSummary>>(`/apartments?${query.toString()}`, {
    token: token(),
  });
}

export function getApartmentDetail(apartmentId: number) {
  return apiRequest<ApartmentDetail>(`/apartments/${apartmentId}`, { token: token() });
}

export function createApartment(body: {
  number: string;
  building_id: number;
  entrance_id?: number;
  is_virtual?: boolean;
}) {
  return apiRequest<ApartmentDetail>('/apartments', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function addApartmentMember(
  apartmentId: number,
  body: {
    user_id?: number;
    login?: string;
    password?: string;
    name?: string;
  },
) {
  return apiRequest<{
    user_id: number;
    apartment_id: number;
    role: string;
    permissions: Record<string, boolean>;
  }>(`/apartments/${apartmentId}/members`, {
    method: 'POST',
    body,
    token: token(),
  });
}

export function addVehicle(apartmentId: number, body: { plate: string; brand?: string }) {
  return apiRequest<Vehicle>(`/apartments/${apartmentId}/vehicles`, {
    method: 'POST',
    body,
    token: token(),
  });
}

export function createPanelCode(apartmentId: number) {
  return apiRequest<PanelCode>(`/apartments/${apartmentId}/panel-code`, {
    method: 'POST',
    token: token(),
  });
}

export function getKeys() {
  return apiRequest<ListResponse<AccessKey>>('/keys?limit=200', { token: token() });
}

export function createKey(body: {
  uid: string;
  type: string;
  user_id?: number;
  vehicle_id?: number;
}) {
  return apiRequest<AccessKey>('/keys', {
    method: 'POST',
    body,
    token: token(),
  });
}

export function patchKey(keyId: number, status: string) {
  return apiRequest<AccessKey>(`/keys/${keyId}`, {
    method: 'PATCH',
    body: { status },
    token: token(),
  });
}

export function getRfidReaders() {
  return apiRequest<ListResponse<RfidReader>>('/devices?type=rfid&limit=100', {
    token: token(),
  });
}

export function enrollReader(deviceId: string, timeout = 30) {
  return apiRequest<{ command_id: string; status: string }>(
    `/readers/${encodeURIComponent(deviceId)}/enroll`,
    {
      method: 'POST',
      body: { timeout },
      token: token(),
    },
  );
}

export function getParkingSpots() {
  return apiRequest<ListResponse<ParkingSpot>>('/parking/spots', { token: token() });
}

export function patchParkingSpot(
  spotId: string,
  body: { type?: string; apartment_id?: number },
) {
  return apiRequest<ParkingSpot>(`/parking/spots/${encodeURIComponent(spotId)}`, {
    method: 'PATCH',
    body,
    token: token(),
  });
}
