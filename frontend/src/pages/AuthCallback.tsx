import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { afterLogin, setToken } from '../lib/api';

export default function AuthCallback() {
  const nav = useNavigate();
  useEffect(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get('token');
    if (token) { setToken(token); nav(afterLogin(), { replace: true }); }
    else nav('/login?erro=oauth', { replace: true });
  }, [nav]);
  return <div className="p-8">Entrando...</div>;
}
