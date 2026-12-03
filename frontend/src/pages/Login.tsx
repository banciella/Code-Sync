import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { afterLogin, api, post, setToken } from '../lib/api';

export default function Login() {
  const nav = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState(new URLSearchParams(location.search).get('erro') ? 'Falha no login social' : '');
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState({ google: false, github: false });

  useEffect(() => { api('/auth/providers').then(setProviders).catch(() => {}); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(''); setLoading(true);
    try {
      const r = await post<{ token: string }>(`/auth/${mode}`, form);
      setToken(r.token);
      nav(afterLogin(), { replace: true });
    } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
  }

  return (
    <div className="h-full flex items-center justify-center">
      <div className="w-full max-w-sm bg-vs-side border border-vs-border rounded-lg p-8 space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-semibold text-white">⚡ CodeSync</h1>
          <p className="text-sm text-gray-400 mt-1">Código sincronizado em tempo real, direto no navegador</p>
        </div>
        <div className="space-y-2">
          {providers.google && <a className="btn w-full block text-center !bg-white !text-black" href="/api/auth/google">Entrar com Google</a>}
          {providers.github && <a className="btn w-full block text-center !bg-[#24292f]" href="/api/auth/github">Entrar com GitHub</a>}
        </div>
        {(providers.google || providers.github) && <div className="text-center text-xs text-gray-500">ou</div>}
        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && <input className="input" placeholder="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />}
          <input className="input" type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input className="input" type="password" placeholder="Senha" minLength={mode === 'register' ? 8 : 1} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          {err && <p className="text-red-400 text-sm">{err}</p>}
          <button className="btn w-full" disabled={loading}>{loading ? '...' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
        </form>
        <button type="button" className="text-sm text-vs-accent w-full" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
        </button>
      </div>
    </div>
  );
}
