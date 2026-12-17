import { useEffect, useState, type FormEvent } from "react";
import { LogOut, LocateFixed, Plus, X } from "lucide-react";
import IncidentMap from "../components/IncidentMap";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { socket } from "../services/socket";
import type { Incident, IncidentStatus, Severity } from "../types";

const statuses: IncidentStatus[] = ["OPEN", "ASSIGNED", "EN_ROUTE", "RESOLVED"];

function personName(person: Incident["reportedBy"] | Incident["assignedTo"]): string {
  if (!person) return "Unassigned";
  return typeof person === "string" ? person : person.name;
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<Severity>("MEDIUM");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<Incident[]>("/api/incidents").then(({ data }) => setIncidents(data)).catch(console.error);

    socket.connect();
    const created = (incident: Incident) => setIncidents((current) => [incident, ...current.filter((item) => item._id !== incident._id)]);
    const updated = (incident: Incident) => setIncidents((current) => current.map((item) => item._id === incident._id ? incident : item));
    socket.on("incident:created", created);
    socket.on("incident:updated", updated);
    return () => {
      socket.off("incident:created", created);
      socket.off("incident:updated", updated);
      socket.disconnect();
    };
  }, []);

  const mapClick = (clickedLat: number, clickedLng: number) => {
    setLat(clickedLat.toFixed(6));
    setLng(clickedLng.toFixed(6));
    setModalOpen(true);
  };

  const useGps = () => {
    setError("");
    navigator.geolocation?.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLng(position.coords.longitude.toFixed(6));
      },
      () => setError("Location permission denied or unavailable."),
    );
  };

  const reportEmergency = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!lat || !lng) {
      setError("Provide latitude and longitude or use GPS.");
      return;
    }
    try {
      await api.post("/api/incidents", {
        title,
        description,
        severity,
        location: { lat: Number(lat), lng: Number(lng), ...(address ? { address } : {}) },
      });
      setModalOpen(false);
      setTitle("");
      setDescription("");
      setLat("");
      setLng("");
      setAddress("");
    } catch {
      setError("Unable to report this emergency.");
    }
  };

  const updateStatus = async (id: string, status: IncidentStatus) => {
    await api.patch(`/api/incidents/${id}/status`, { status });
  };

  const canUpdateStatus = user?.role === "responder" || user?.role === "admin";
  const inputClass = "w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400";

  return (
    <main className="h-screen overflow-hidden bg-slate-950 text-slate-100">
      <header className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <div>
          <p className="text-xs tracking-[0.25em] text-cyan-400">RESCUE GRID</p>
          <p className="text-sm text-slate-400">Operations center · {user?.name} ({user?.role})</p>
        </div>
        <button onClick={logout} className="flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-sm hover:border-red-400 hover:text-red-300">
          <LogOut size={16} /> Logout
        </button>
      </header>

      <div className="grid h-[calc(100vh-4rem)] grid-cols-1 md:grid-cols-[minmax(0,2fr)_420px]">
        <section className="min-h-[50vh] border-r border-slate-800">
          <IncidentMap incidents={incidents} onMapClick={mapClick} />
        </section>
        <aside className="flex min-h-0 flex-col bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800 p-4">
            <h2 className="font-semibold">Live incidents <span className="text-cyan-400">({incidents.length})</span></h2>
            <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 rounded-md bg-red-500 px-3 py-2 text-sm font-semibold text-white hover:bg-red-400">
              <Plus size={16} /> Report Emergency
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {incidents.map((incident) => (
              <article key={incident._id} className="rounded-lg border border-slate-700 bg-slate-950 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold">{incident.title}</h3>
                  <span className="text-xs text-slate-400">{incident.severity}</span>
                </div>
                <p className="mt-2 text-sm text-slate-400">{incident.description}</p>
                <p className="mt-2 text-xs text-slate-500">Reporter: {personName(incident.reportedBy)} · Assignee: {personName(incident.assignedTo)}</p>
                {canUpdateStatus ? (
                  <label className="mt-3 block text-xs text-slate-400">Status
                    <select
                      className={`${inputClass} mt-1`}
                      value={incident.status}
                      onChange={(event) => updateStatus(incident._id, event.target.value as IncidentStatus).catch(() => undefined)}
                    >
                      {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                ) : <p className="mt-3 text-xs font-semibold text-cyan-400">{incident.status}</p>}
              </article>
            ))}
            {!incidents.length && <p className="text-center text-sm text-slate-500">No active incidents.</p>}
          </div>
        </aside>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={reportEmergency} className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold">Report emergency</h2>
              <button type="button" onClick={() => setModalOpen(false)}><X /></button>
            </div>
            <div className="space-y-3">
              <input className={inputClass} placeholder="Emergency title" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <textarea className={`${inputClass} min-h-24`} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} required />
              <select className={inputClass} value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
                <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="CRITICAL">CRITICAL</option>
              </select>
              <button type="button" onClick={useGps} className="flex w-full items-center justify-center gap-2 rounded-md border border-cyan-500 py-2 text-sm text-cyan-300">
                <LocateFixed size={16} /> Use My GPS Location
              </button>
              <div className="grid grid-cols-2 gap-3">
                <input className={inputClass} type="number" step="any" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} />
                <input className={inputClass} type="number" step="any" placeholder="Longitude" value={lng} onChange={(e) => setLng(e.target.value)} />
              </div>
              <p className="text-xs text-slate-500">Or click a location on the map (this closes and reopens the form with coordinates).</p>
              <input className={inputClass} placeholder="Address (optional)" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
            <button className="mt-5 w-full rounded-md bg-red-500 py-2.5 font-semibold hover:bg-red-400">Submit emergency</button>
          </form>
        </div>
      )}
    </main>
  );
}
