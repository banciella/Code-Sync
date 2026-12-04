import { api, del, getToken, patch } from './api';

export interface Asset {
  id: string;
  name: string;
  mime: string;
  size: number;
  created_at: string;
  uploaded_by_name: string | null;
}

export const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const MAX_ASSET_SIZE = 5 * 1024 * 1024;

const authHeader = (): Record<string, string> => {
  const t = getToken();
  return t ? { Authorization: 'Bearer ' + t } : {};
};

export const listAssets = (wsId: string) => api<Asset[]>(`/workspaces/${wsId}/assets`);
export const renameAsset = (wsId: string, id: string, name: string) => patch(`/workspaces/${wsId}/assets/${id}`, { name });
export const deleteAsset = (wsId: string, id: string) => del(`/workspaces/${wsId}/assets/${id}`);

export async function uploadAsset(wsId: string, file: Blob, name: string): Promise<Asset> {
  const res = await fetch(`/api/workspaces/${wsId}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream', ...authHeader() },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erro ao enviar imagem');
  return data as Asset;
}

export async function fetchAssetBlob(wsId: string, id: string): Promise<Blob> {
  const res = await fetch(`/api/workspaces/${wsId}/assets/${id}/raw`, { headers: authHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Erro ao carregar imagem');
  }
  return res.blob();
}

export async function downloadAsset(wsId: string, asset: Asset) {
  const blob = await fetchAssetBlob(wsId, asset.id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = asset.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function printName(type: string) {
  const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1] || 'png';
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `print-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.${ext}`;
}