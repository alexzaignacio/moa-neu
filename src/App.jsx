import { useAuth } from "./contexts/AuthContext";
import LoginScreen from "./components/LoginScreen";
import Dashboard from "./components/Dashboard";

export default function App() {
  const { profile, loading } = useAuth();

  if (loading) return <div className="loader">Loading…</div>;
  if (!profile) return <LoginScreen />;

  return <Dashboard />;
}
