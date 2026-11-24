import { apiRequest } from './client';

export type LoginPayload = {
  login: string;
  password: string;
};

export type LoginResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: {
    id: number;
    login: string;
    role: string;
  };
};

// POST /api/v1/auth/login — вход по логину и паролю.
export function login(payload: LoginPayload): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: payload,
  });
}
