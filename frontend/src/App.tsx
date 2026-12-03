import { Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './lib/api';
import Login from './pages/Login';
import AuthCallback from './pages/AuthCallback';
import Dashboard from './pages/Dashboard';
import Workspace from './pages/Workspace';
import Join from './pages/Join';

const Private = ({ children }: { children: JSX.Element }) => (getToken() ? children : <Navigate to="/login" replace />);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/" element={<Private><Dashboard /></Private>} />
      <Route path="/w/:id" element={<Private><Workspace /></Private>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
