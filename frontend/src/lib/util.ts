export const PALETTE = ['#3b82f6', '#22c55e', '#f97316', '#a855f7', '#ec4899', '#eab308', '#14b8a6', '#ef4444'];
export const colorFor = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

const LANGS: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', json: 'json', html: 'html', css: 'css', scss: 'scss', md: 'markdown', sql: 'sql', java: 'java',
  cs: 'csharp', go: 'go', rs: 'rust', php: 'php', rb: 'ruby', sh: 'shell', yml: 'yaml', yaml: 'yaml', xml: 'xml', c: 'c', cpp: 'cpp',
};
export const languageFor = (path: string) => LANGS[path.split('.').pop()?.toLowerCase() || ''] || 'plaintext';

export type Role = 'owner' | 'editor' | 'viewer';
export interface FileRow { id: string; path: string; is_folder: boolean }
export interface PresenceUser { id: string; name: string; color: string; role: Role }
export interface User { id: string; name: string; email: string }
