export type User = {
  id: string;
  name: string;
  email: string;
  credits: number;
  plan: string | null;
  planExpiresAt: number | null;
  planActive: boolean;
  referralCode: string;
};

export type FileItem = { id: string; ownerId: string; name: string; sizeKb: number; pages: number };

export type Job = {
  id: string;
  fileId: string;
  tool: string;
  status: string;
  usedCredit: boolean;
  createdAt: number;
};

export type Order = { id: string; pack: string; amount: number; status: string };

const TOKEN_KEY = 'docpilot_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'REQUEST_FAILED');
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/api/auth/login', { email, password }),
  me: () => request<{ user: User }>('GET', '/api/me'),
  files: () => request<{ items: FileItem[] }>('GET', '/api/files'),
  jobs: (page: number, limit = 10) =>
    request<{ items: Job[]; page: number; limit: number; total: number }>(
      'GET',
      `/api/jobs?page=${page}&limit=${limit}`,
    ),
  runTool: (tool: string, fileId: string) =>
    request<{ job: Job; credits: number }>('POST', '/api/tools/run', { tool, fileId }),
  createOrder: (pack: string) => request<{ order: Order }>('POST', '/api/payments/create-order', { pack }),
};
