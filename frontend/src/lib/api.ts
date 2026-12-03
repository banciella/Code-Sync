const KEY = 'cs_token';
export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t: string) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export function afterLogin() {
  const next = sessionStorage.getItem('cs_next') || '/';
  sessionStorage.removeItem('cs_next');
  return next;
}

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch('/api' + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/')) {
    clearToken();
    sessionStorage.setItem('cs_next', location.pathname);
    location.href = '/login';
  }
  if (!res.ok) throw new Error(data.error || 'Erro inesperado');
  return data as T;
}

export const post = <T = any>(p: string, body?: unknown) => api<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}) });
export const patch = <T = any>(p: string, body?: unknown) => api<T>(p, { method: 'PATCH', body: JSON.stringify(body ?? {}) });
export const del = <T = any>(p: string) => api<T>(p, { method: 'DELETE' });
