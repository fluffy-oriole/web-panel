import { apiRequest } from './client';

export type SignUpPayload = {
  name: string;
  email: string;
  password: string;
};

export type SignUpResponse = {
  id?: string | number;
  message?: string;
};

// В SMA-14 (контракты) публичный эндпоинт саморегистрации не описан.
// Путь можно скорректировать под фактический backend (например, /auth/register).
export function signUp(payload: SignUpPayload): Promise<SignUpResponse> {
  return apiRequest<SignUpResponse>('/auth/register', {
    method: 'POST',
    body: payload,
  });
}

export type LoginPayload = {
  login: string;
  password: string;
};

export type LoginResponse = {
  access_token?: string;
  refresh_token?: string;
  access?: string;
  refresh?: string;
  token?: string;
  [key: string]: unknown;
};

// SMA-14: POST /auth/login — вход по логину и паролю → access + refresh.
export function login(payload: LoginPayload): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: payload,
  });
}

