import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getToken, post } from '../lib/api';

export default function Join() {
  const { code } = useParams();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!getToken()) { sessionStorage.setItem('cs_next', location.pathname); nav('/login', { replace: true }); return; }
    post<{ id: string }>(`/workspaces/join/${code}`).then((r) => nav(`/w/${r.id}`, { replace: true })).catch((e) => setErr(e.message));
  }, [code, nav]);
  return <div className="p-8">{err ? <span className="text-red-400">{err}</span> : 'Entrando no workspace...'}</div>;
}
