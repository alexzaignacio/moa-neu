import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { fetchMoas, saveMoa, setMoaDeleted } from "../services/moaService";

export default function Dashboard() {
  const { profile, signOut, user } = useAuth();
  const [moas, setMoas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newMoa, setNewMoa] = useState({
    company: "",
    address: "",
    contact: "",
    email: "",
    industry: "",
    effectiveDate: "",
    expiryDate: "",
    status: "",
    college: "",
  });

  const canEdit = useMemo(() => {
    if (!profile) return false;
    return profile.role === "Admin" || (profile.role === "Faculty" && profile.canMaintainMOA);
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    fetchMoas(profile.role)
      .then((data) => setMoas(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [profile]);

  const refresh = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = await fetchMoas(profile.role);
      setMoas(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    setError(null);
    try {
      await saveMoa(newMoa, user.email);
      setShowAdd(false);
      setNewMoa({
        company: "",
        address: "",
        contact: "",
        email: "",
        industry: "",
        effectiveDate: "",
        expiryDate: "",
        status: "",
        college: "",
      });
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleDeleted = async (hteid, isDeleted) => {
    setError(null);
    try {
      await setMoaDeleted(hteid, isDeleted, user.email);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!profile) return null;

  return (
    <div className="dashboard">
      <header className="dashboardHeader">
        <div>
          <h1>NEU MOA Portal</h1>
          <p className="subtitle">
            Logged in as <strong>{profile.email}</strong> ({profile.role})
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <section className="content">
        <div className="toolbar">
          {canEdit && (
            <button className="btn primary" onClick={() => setShowAdd((v) => !v)}>
              {showAdd ? "Cancel" : "Add MOA"}
            </button>
          )}
          <span className="note">{moas.length} records</span>
        </div>

        {showAdd && (
          <div className="card">
            <h2>Add new MOA</h2>
            <div className="grid">
              <input
                value={newMoa.company}
                onChange={(e) => setNewMoa((v) => ({ ...v, company: e.target.value }))}
                placeholder="Company"
              />
              <input
                value={newMoa.address}
                onChange={(e) => setNewMoa((v) => ({ ...v, address: e.target.value }))}
                placeholder="Address"
              />
              <input
                value={newMoa.contact}
                onChange={(e) => setNewMoa((v) => ({ ...v, contact: e.target.value }))}
                placeholder="Contact"
              />
              <input
                value={newMoa.email}
                onChange={(e) => setNewMoa((v) => ({ ...v, email: e.target.value }))}
                placeholder="Email"
              />
              <input
                value={newMoa.industry}
                onChange={(e) => setNewMoa((v) => ({ ...v, industry: e.target.value }))}
                placeholder="Industry"
              />
              <input
                value={newMoa.college}
                onChange={(e) => setNewMoa((v) => ({ ...v, college: e.target.value }))}
                placeholder="College"
              />
              <input
                value={newMoa.effectiveDate}
                onChange={(e) => setNewMoa((v) => ({ ...v, effectiveDate: e.target.value }))}
                placeholder="Effective Date (YYYY-MM-DD)"
              />
              <input
                value={newMoa.expiryDate}
                onChange={(e) => setNewMoa((v) => ({ ...v, expiryDate: e.target.value }))}
                placeholder="Expiry Date (YYYY-MM-DD)"
              />
              <input
                value={newMoa.status}
                onChange={(e) => setNewMoa((v) => ({ ...v, status: e.target.value }))}
                placeholder="Status"
              />
            </div>
            <button className="btn primary" onClick={handleAdd}>
              Save
            </button>
          </div>
        )}

        {loading ? (
          <p>Loading…</p>
        ) : error ? (
          <p className="error">{error}</p>
        ) : (
          <div className="card">
            <table className="moaTable">
              <thead>
                <tr>
                  <th>HTE ID</th>
                  <th>Company</th>
                  <th>College</th>
                  <th>Status</th>
                  <th>Expiry</th>
                  <th>Category</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {moas.map((m) => (
                  <tr key={m.hteid}>
                    <td>{m.hteid}</td>
                    <td>{m.company}</td>
                    <td>{m.college}</td>
                    <td>{m.status}</td>
                    <td>{m.expiryDate ? new Date(m.expiryDate).toISOString().slice(0, 10) : ""}</td>
                    <td>{m.category}</td>
                    <td>
                      {canEdit && (
                        <button className="btn" onClick={() => toggleDeleted(m.hteid, true)}>
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
