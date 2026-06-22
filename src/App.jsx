import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/useAuth';
import Login from './pages/Login';
import SelectCompany from './pages/SelectCompany';
import Signup from './pages/Signup';
import Dashboard from './pages/Dashboard';
import SeedTestData from './pages/SeedTestData';

const Spinner = () => (
  <div style={{
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flex: 1,
    width: '100%',
    minHeight: '100dvh',
    background: 'linear-gradient(155deg, #070d18 0%, #0c182e 45%, #0c3f38 100%)',
  }}>
    <div style={{
      width: 44, height: 44,
      border: '3.5px solid rgba(45,212,191,.2)',
      borderTopColor: '#2dd4bf',
      borderRadius: '50%',
      animation: 'spin 0.75s linear infinite',
      boxShadow: '0 0 40px rgba(13,148,136,.25)',
    }} />
  </div>
);

/** Page login : visiteurs uniquement ; si déjà connecté → choix société ou dashboard */
function LoginRoute({ children }) {
  const { isAuthenticated, hasSociete, loading } = useAuth();
  if (loading) return <Spinner />;
  if (isAuthenticated && hasSociete) return <Navigate to="/dashboard" replace />;
  if (isAuthenticated && !hasSociete) return <Navigate to="/select-company" replace />;
  return children;
}

/** Choix de société : session active sans société courante */
function SelectCompanyRoute({ children }) {
  const { isAuthenticated, hasSociete, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (hasSociete) return <Navigate to="/dashboard" replace />;
  return children;
}

function SignupRoute({ children }) {
  const { isAuthenticated, hasSociete, loading } = useAuth();
  if (loading) return <Spinner />;
  if (isAuthenticated && hasSociete) return <Navigate to="/dashboard" replace />;
  if (isAuthenticated && !hasSociete) return <Navigate to="/select-company" replace />;
  return children;
}

/** Tableau de bord : connecté et société sélectionnée */
function DashboardRoute({ children }) {
  const { isAuthenticated, hasSociete, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!hasSociete) return <Navigate to="/select-company" replace />;
  return children;
}

export default function App() {
  return (
    <div
      className="app-viewport-fill"
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        minHeight: 0,
        alignSelf: 'stretch',
      }}
    >
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/index.html" element={<Navigate to="/login" replace />} />
      <Route path="/login.html" element={<Navigate to="/login" replace />} />
      <Route path="/signup.html" element={<Navigate to="/signup" replace />} />

      <Route
        path="/login"
        element={
          <LoginRoute>
            <Login />
          </LoginRoute>
        }
      />

      <Route
        path="/select-company"
        element={
          <SelectCompanyRoute>
            <SelectCompany />
          </SelectCompanyRoute>
        }
      />

      <Route
        path="/signup"
        element={
          <SignupRoute>
            <Signup />
          </SignupRoute>
        }
      />

      <Route
        path="/dashboard/*"
        element={
          <DashboardRoute>
            <Dashboard />
          </DashboardRoute>
        }
      />

      <Route path="/seed-test-data" element={<SeedTestData />} />
      <Route path="/seed-test-data.html" element={<Navigate to="/seed-test-data" replace />} />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
    </div>
  );
}