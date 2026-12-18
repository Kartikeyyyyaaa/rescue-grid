import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { LogOut, LocateFixed, Plus, X } from "lucide-react";
import IncidentMap from "../components/IncidentMap";
import { useAuth } from "../context/AuthContext";
import {
  api,
  assignIncident,
  allocateResource,
  createResource,
  deleteResource,
  getResources,
  getResponders,
  getAnalytics,
  updateAvailability,
  updateResource,
} from "../services/api";
import { socket } from "../services/socket";
import type { AnalyticsSummary, Incident, IncidentStatus, ResponderAvailability, Resource as RescueResource, ResourceType, Severity, User } from "../types";
import { getQueuedReports, queueReport, removeQueuedReport } from "../utils/offlineQueue";

const statuses: IncidentStatus[] = ["OPEN", "ASSIGNED", "DISPATCHED", "EN_ROUTE", "RESOLVED"];
const availabilityOptions: ResponderAvailability[] = ["AVAILABLE", "BUSY", "OFFLINE"];

function personName(person: Incident["reportedBy"] | Incident["assignedTo"]): string {
  if (!person) return "Unassigned";
  return typeof person === "string" ? person : person.name;
}

function AnalyticsPanel({ analytics }: { analytics: AnalyticsSummary | null }) {
  if (!analytics) {
    return <div className="p-4 text-sm text-slate-400">Loading analytics...</div>;
  }

  const severityOrder = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
  const statusOrder = ["OPEN", "DISPATCHED", "ASSIGNED", "EN_ROUTE", "RESOLVED"];
  const maxValue = (values: number[]) => Math.max(1, ...values);

  const Breakdown = ({ title, values, keys, colors }: {
    title: string;
    values: Record<string, number>;
    keys: string[];
    colors: string[];
  }) => (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      <div className="space-y-2">
        {keys.map((key, index) => {
          const count = values[key] ?? 0;
          return (
            <div key={key}>
              <div className="mb-1 flex justify-between text-xs"><span>{key}</span><span>{count}</span></div>
              <div className="h-2 rounded bg-slate-800">
                <div className={`h-2 rounded ${colors[index % colors.length]}`} style={{ width: `${(count / maxValue(keys.map((item) => values[item] ?? 0))) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const kpis = [
    ["Total", analytics.totalIncidents],
    ["Open", analytics.byStatus.OPEN ?? 0],
    ["Dispatched", analytics.byStatus.DISPATCHED ?? 0],
    ["Resolved", analytics.byStatus.RESOLVED ?? 0],
    ["Avg resolution", `${analytics.averageResolutionMinutes} min`],
    ["Available responders", analytics.availableResponders],
  ];

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
      <div className="grid grid-cols-2 gap-2">
        {kpis.map(([label, value]) => (
          <div key={String(label)} className="rounded-lg border border-slate-700 bg-slate-950 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-bold text-cyan-300">{value}</p>
          </div>
        ))}
      </div>
      <Breakdown title="Severity" values={analytics.bySeverity} keys={severityOrder} colors={["bg-red-500", "bg-orange-500", "bg-yellow-500", "bg-green-500"]} />
      <Breakdown title="Status" values={analytics.byStatus} keys={statusOrder} colors={["bg-cyan-500", "bg-blue-500", "bg-indigo-500", "bg-violet-500", "bg-green-500"]} />
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Recent Resolved History</h3>
        <div className="space-y-2">
          {analytics.recentResolved.map((incident) => (
            <div key={incident._id} className="rounded border border-slate-700 bg-slate-950 p-2">
              <p className="text-sm font-semibold">{incident.title}</p>
              <p className="text-xs text-slate-500">
                {incident.severity} · {incident.resolvedAt ? new Date(incident.resolvedAt).toLocaleString() : "No timestamp"}
                {incident.assignedTo && ` · ${typeof incident.assignedTo === "string" ? incident.assignedTo : incident.assignedTo.name}`}
              </p>
            </div>
          ))}
          {!analytics.recentResolved.length && <p className="text-sm text-slate-500">No resolved incidents.</p>}
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [responders, setResponders] = useState<User[]>([]);
  const [resources, setResources] = useState<RescueResource[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"incidents" | "resources" | "analytics">("incidents");
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [assignmentSelections, setAssignmentSelections] = useState<Record<string, string>>({});
  const [resourceSelections, setResourceSelections] = useState<Record<string, string>>({});
  const [resourceQuantities, setResourceQuantities] = useState<Record<string, number>>({});
  const [resourceModalOpen, setResourceModalOpen] = useState(false);
  const [resourceName, setResourceName] = useState("");
  const [resourceType, setResourceType] = useState<ResourceType>("OTHER");
  const [resourceQuantity, setResourceQuantity] = useState("1");
  const [resourceLocation, setResourceLocation] = useState("");
  const [availability, setAvailability] = useState<ResponderAvailability>(user?.availability ?? "AVAILABLE");
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<Severity>("MEDIUM");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [queuedCount, setQueuedCount] = useState(() => getQueuedReports().length);
  const [toast, setToast] = useState("");
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const refreshAnalytics = useCallback(() => {
    if (user?.role !== "admin") return;
    getAnalytics().then(({ data }) => setAnalytics(data)).catch(console.error);
  }, [user?.role]);

  useEffect(() => {
    if (sidebarTab === "analytics") refreshAnalytics();
  }, [sidebarTab, refreshAnalytics]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 4000);
  };

  const syncQueuedReports = useCallback(async () => {
    if (!navigator.onLine || syncingRef.current) return;
    const reports = getQueuedReports();
    if (!reports.length) return;

    syncingRef.current = true;
    setSyncing(true);
    for (const report of reports) {
      try {
        await api.post("/api/incidents", {
          title: report.title,
          description: report.description,
          severity: report.severity,
          location: report.location,
        });
        removeQueuedReport(report.localId);
        setQueuedCount(getQueuedReports().length);
      } catch (syncError) {
        if (isAxiosError(syncError) && (!syncError.response || syncError.code === "ERR_NETWORK")) {
          break;
        }
        // Keep server-validation failures queued for visibility/manual retry.
        break;
      }
    }
    syncingRef.current = false;
    setSyncing(false);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncQueuedReports();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    setIsOnline(navigator.onLine);
    if (navigator.onLine) void syncQueuedReports();
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncQueuedReports]);

  useEffect(() => {
    api.get<Incident[]>("/api/incidents").then(({ data }) => setIncidents(data)).catch(console.error);
    getResources().then(({ data }) => setResources(data)).catch(console.error);
    if (user?.role === "admin" || user?.role === "responder") {
      getResponders().then(({ data }) => setResponders(data)).catch(console.error);
    }

    socket.connect();
    const created = (incident: Incident) => setIncidents((current) => [incident, ...current.filter((item) => item._id !== incident._id)]);
    const updated = (incident: Incident) => setIncidents((current) => current.map((item) => item._id === incident._id ? incident : item));
    const responderUpdated = (respondersUpdated: User) => {
      setResponders((current) => {
        const id = respondersUpdated._id ?? respondersUpdated.id;
        if (!id) return current;
        return current.some((item) => (item._id ?? item.id) === id)
          ? current.map((item) => (item._id ?? item.id) === id ? respondersUpdated : item)
          : [...current, respondersUpdated];
      });
      const ownId = user?._id ?? user?.id;
      const updatedId = respondersUpdated._id ?? respondersUpdated.id;
      if (ownId && updatedId === ownId && respondersUpdated.availability) {
        setAvailability(respondersUpdated.availability);
      }
    };
    const resourceUpdated = (resource: RescueResource) => {
      setResources((current) => current.some((item) => item._id === resource._id)
        ? current.map((item) => item._id === resource._id ? resource : item)
        : [...current, resource]);
    };
    const resourceDeleted = (resource: { _id: string }) => {
      setResources((current) => current.filter((item) => item._id !== resource._id));
    };
    socket.on("incident:created", created);
    socket.on("incident:updated", updated);
    socket.on("responder:updated", responderUpdated);
    socket.on("resource:updated", resourceUpdated);
    socket.on("resource:deleted", resourceDeleted);
    const refreshFromIncidentEvent = () => refreshAnalytics();
    socket.on("incident:created", refreshFromIncidentEvent);
    socket.on("incident:updated", refreshFromIncidentEvent);
    socket.on("responder:updated", refreshFromIncidentEvent);
    return () => {
      socket.off("incident:created", created);
      socket.off("incident:updated", updated);
      socket.off("responder:updated", responderUpdated);
      socket.off("resource:updated", resourceUpdated);
      socket.off("resource:deleted", resourceDeleted);
      socket.off("incident:created", refreshFromIncidentEvent);
      socket.off("incident:updated", refreshFromIncidentEvent);
      socket.off("responder:updated", refreshFromIncidentEvent);
      socket.disconnect();
    };
  }, [user?._id, user?.id, user?.role, refreshAnalytics]);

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
    const payload = {
      title,
      description,
      severity,
      location: { lat: Number(lat), lng: Number(lng), ...(address ? { address } : {}) },
    };
    if (!navigator.onLine) {
      queueReport(payload);
      setQueuedCount(getQueuedReports().length);
      setModalOpen(false);
      showToast("Saved offline — will auto-sync when connection returns");
      setTitle("");
      setDescription("");
      setLat("");
      setLng("");
      setAddress("");
      return;
    }
    try {
      await api.post("/api/incidents", payload);
      setModalOpen(false);
      setTitle("");
      setDescription("");
      setLat("");
      setLng("");
      setAddress("");
    } catch (requestError) {
      if (isAxiosError(requestError) && (!requestError.response || requestError.code === "ERR_NETWORK")) {
        queueReport(payload);
        setQueuedCount(getQueuedReports().length);
        setModalOpen(false);
        showToast("Saved offline — will auto-sync when connection returns");
        setTitle("");
        setDescription("");
        setLat("");
        setLng("");
        setAddress("");
      } else {
        setError("Unable to report this emergency.");
      }
    }
  };

  const updateStatus = async (id: string, status: IncidentStatus) => {
    await api.patch(`/api/incidents/${id}/status`, { status });
  };

  const changeAvailability = async (next: ResponderAvailability) => {
    setAvailability(next);
    await updateAvailability(next).catch(() => setAvailability(user?.availability ?? "AVAILABLE"));
  };

  const assignResponder = async (incidentId: string) => {
    const responderId = assignmentSelections[incidentId];
    if (responderId) await assignIncident(incidentId, responderId).catch(() => undefined);
  };

  const allocate = async (incidentId: string) => {
    const resourceId = resourceSelections[incidentId];
    const quantity = resourceQuantities[incidentId] ?? 1;
    if (resourceId) await allocateResource(incidentId, resourceId, quantity).catch(() => undefined);
  };

  const addResource = async (event: FormEvent) => {
    event.preventDefault();
    const quantity = Number(resourceQuantity);
    await createResource({
      name: resourceName,
      type: resourceType,
      quantity,
      availableQuantity: quantity,
      ...(resourceLocation ? { location: resourceLocation } : {}),
    }).catch(() => undefined);
    setResourceModalOpen(false);
    setResourceName("");
    setResourceQuantity("1");
    setResourceLocation("");
  };

  const quickEditResource = async (resource: RescueResource) => {
    const next = window.prompt("Available quantity", String(resource.availableQuantity));
    if (next === null) return;
    const availableQuantity = Number(next);
    if (Number.isFinite(availableQuantity)) {
      await updateResource(resource._id, { availableQuantity, quantity: Math.max(resource.quantity, availableQuantity) }).catch(() => undefined);
    }
  };

  const canUpdateStatus = user?.role === "responder" || user?.role === "admin";
  const availableResponders = responders.filter((responder) => responder.availability === "AVAILABLE");
  const inputClass = "w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400";

  return (
    <main className="h-screen overflow-hidden bg-slate-950 text-slate-100">
      <header className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <div>
          <p className="text-xs tracking-[0.25em] text-cyan-400">RESCUE GRID</p>
          <p className="text-sm text-slate-400">Operations center · {user?.name} ({user?.role})</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${isOnline ? "bg-green-900 text-green-300" : "bg-amber-900 text-amber-300"}`}>
              {isOnline ? "ONLINE" : "OFFLINE"}
            </span>
            {queuedCount > 0 && (
              <span className="text-xs text-amber-300">{queuedCount} queued</span>
            )}
            {queuedCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => void syncQueuedReports()}
                disabled={syncing}
                className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-300 disabled:opacity-50"
              >
                {syncing ? "Syncing…" : "Sync now"}
              </button>
            )}
          </div>
          {user?.role === "responder" && (
            <label className="flex items-center gap-2 text-xs text-slate-400">Availability
              <select
                value={availability}
                onChange={(event) => changeAvailability(event.target.value as ResponderAvailability)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-100"
              >
                {availabilityOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
          )}
          <button onClick={logout} className="flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-sm hover:border-red-400 hover:text-red-300">
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>
      {toast && (
        <div className="fixed left-1/2 top-20 z-[1200] -translate-x-1/2 rounded-md border border-amber-700 bg-slate-900 px-4 py-2 text-sm text-amber-300 shadow-xl">
          {toast}
        </div>
      )}

      <div className="grid h-[calc(100vh-4rem)] grid-cols-1 md:grid-cols-[minmax(0,2fr)_420px]">
        <section className="min-h-[50vh] border-r border-slate-800">
          <IncidentMap incidents={incidents} onMapClick={mapClick} />
        </section>
        <aside className="flex min-h-0 flex-col bg-slate-900">
          <div className={`grid border-b border-slate-800 ${user?.role === "admin" ? "grid-cols-3" : "grid-cols-2"}`}>
            <button onClick={() => setSidebarTab("incidents")} className={`py-3 text-sm ${sidebarTab === "incidents" ? "border-b-2 border-cyan-400 text-cyan-300" : "text-slate-400"}`}>Incidents</button>
            <button onClick={() => setSidebarTab("resources")} className={`py-3 text-sm ${sidebarTab === "resources" ? "border-b-2 border-cyan-400 text-cyan-300" : "text-slate-400"}`}>Resources</button>
            {user?.role === "admin" && (
              <button onClick={() => setSidebarTab("analytics")} className={`py-3 text-sm ${sidebarTab === "analytics" ? "border-b-2 border-cyan-400 text-cyan-300" : "text-slate-400"}`}>Analytics</button>
            )}
          </div>
          {sidebarTab === "analytics" ? (
            <AnalyticsPanel analytics={analytics} />
          ) : sidebarTab === "incidents" ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-800 p-4">
                <h2 className="font-semibold">Live incidents <span className="text-cyan-400">({incidents.length})</span></h2>
                <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 rounded-md bg-red-500 px-3 py-2 text-sm font-semibold text-white hover:bg-red-400">
                  <Plus size={16} /> Report
                </button>
              </div>
              {user?.role === "admin" && (
                <div className="border-b border-slate-800 px-4 py-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Responders</p>
                  <div className="flex max-h-20 gap-2 overflow-x-auto">
                    {responders.map((responder) => (
                      <span key={responder._id ?? responder.id} className="whitespace-nowrap rounded border border-slate-700 px-2 py-1 text-xs">
                        {responder.name} · {responder.availability} {responder.unitType ? `· ${responder.unitType}` : ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {incidents.map((incident) => (
                  <article key={incident._id} className="rounded-lg border border-slate-700 bg-slate-950 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{incident.title}</h3>
                      <span className="text-xs text-slate-400">{incident.severity}</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-400">{incident.description}</p>
                    <p className="mt-2 text-xs text-slate-500">Reporter: {personName(incident.reportedBy)} · Assignee: {personName(incident.assignedTo)}</p>
                    {incident.allocatedResources?.length ? (
                      <p className="mt-2 text-xs text-cyan-300">
                        Allocated: {incident.allocatedResources.map((allocation) =>
                          typeof allocation.resource === "string" ? `${allocation.resource} ×${allocation.quantity}` : `${allocation.resource.name} ×${allocation.quantity}`
                        ).join(", ")}
                      </p>
                    ) : null}
                    {canUpdateStatus ? (
                      <label className="mt-3 block text-xs text-slate-400">Status
                        <select className={`${inputClass} mt-1`} value={incident.status}
                          onChange={(event) => updateStatus(incident._id, event.target.value as IncidentStatus).catch(() => undefined)}>
                          {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                        </select>
                      </label>
                    ) : <p className="mt-3 text-xs font-semibold text-cyan-400">{incident.status}</p>}
                    {user?.role === "admin" && incident.status === "OPEN" && !incident.assignedTo && (
                      <div className="mt-3 flex gap-2">
                        <select className={`${inputClass} flex-1`} value={assignmentSelections[incident._id] ?? ""}
                          onChange={(event) => setAssignmentSelections((current) => ({ ...current, [incident._id]: event.target.value }))}>
                          <option value="">Available responder</option>
                          {availableResponders.map((responder) => (
                            <option key={responder._id ?? responder.id} value={responder._id ?? responder.id}>
                              {responder.name}{responder.unitType ? ` · ${responder.unitType}` : ""}
                            </option>
                          ))}
                        </select>
                        <button onClick={() => assignResponder(incident._id)} disabled={!assignmentSelections[incident._id]}
                          className="rounded-md bg-cyan-500 px-3 text-sm font-semibold text-slate-950 disabled:opacity-40">Assign</button>
                      </div>
                    )}
                    {(user?.role === "admin" || user?.role === "responder") && ["OPEN", "DISPATCHED"].includes(incident.status) && (
                      <div className="mt-3 grid grid-cols-[1fr_64px_auto] gap-2">
                        <select className={inputClass} value={resourceSelections[incident._id] ?? ""}
                          onChange={(event) => setResourceSelections((current) => ({ ...current, [incident._id]: event.target.value }))}>
                          <option value="">Resource</option>
                          {resources.filter((resource) => resource.availableQuantity > 0).map((resource) => (
                            <option key={resource._id} value={resource._id}>{resource.name} ({resource.availableQuantity})</option>
                          ))}
                        </select>
                        <input className={inputClass} type="number" min="1" value={resourceQuantities[incident._id] ?? 1}
                          onChange={(event) => setResourceQuantities((current) => ({ ...current, [incident._id]: Number(event.target.value) }))} />
                        <button onClick={() => allocate(incident._id)} disabled={!resourceSelections[incident._id]}
                          className="rounded-md border border-cyan-500 px-2 text-xs text-cyan-300 disabled:opacity-40">Allocate</button>
                      </div>
                    )}
                  </article>
                ))}
                {!incidents.length && <p className="text-center text-sm text-slate-500">No active incidents.</p>}
              </div>
            </>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Live stock</h2>
                {user?.role === "admin" && <button onClick={() => setResourceModalOpen(true)} className="rounded-md bg-cyan-500 px-2 py-1 text-xs font-semibold text-slate-950">+ Add Resource</button>}
              </div>
              <div className="space-y-2">
                {resources.map((resource) => (
                  <div key={resource._id} className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div><p className="font-semibold">{resource.name}</p><p className="text-xs text-slate-500">{resource.type}{resource.location ? ` · ${resource.location}` : ""}</p></div>
                      <span className={`rounded px-2 py-1 text-xs ${resource.status === "AVAILABLE" ? "bg-green-900 text-green-300" : resource.status === "LOW_STOCK" ? "bg-yellow-900 text-yellow-300" : "bg-slate-700 text-slate-300"}`}>{resource.status}</span>
                    </div>
                    <p className="mt-2 text-sm">Available <b>{resource.availableQuantity}</b> / {resource.quantity}</p>
                    {user?.role === "admin" && (
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => quickEditResource(resource)} className="text-xs text-cyan-300">Edit</button>
                        <button onClick={() => deleteResource(resource._id).catch(() => undefined)} className="text-xs text-red-300">Delete</button>
                      </div>
                    )}
                  </div>
                ))}
                {!resources.length && <p className="text-sm text-slate-500">No resources registered.</p>}
              </div>
            </div>
          )}
        </aside>
      </div>

      {resourceModalOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={addResource} className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold">Add resource</h2>
              <button type="button" onClick={() => setResourceModalOpen(false)}><X /></button>
            </div>
            <div className="space-y-3">
              <input className={inputClass} placeholder="Name" value={resourceName} onChange={(e) => setResourceName(e.target.value)} required />
              <select className={inputClass} value={resourceType} onChange={(e) => setResourceType(e.target.value as ResourceType)}>
                <option value="AMBULANCE">AMBULANCE</option><option value="FIRE_TRUCK">FIRE_TRUCK</option>
                <option value="BOAT">BOAT</option><option value="MEDICAL_KIT">MEDICAL_KIT</option>
                <option value="RESCUE_GEAR">RESCUE_GEAR</option><option value="OTHER">OTHER</option>
              </select>
              <input className={inputClass} type="number" min="0" placeholder="Quantity" value={resourceQuantity} onChange={(e) => setResourceQuantity(e.target.value)} required />
              <input className={inputClass} placeholder="Location (optional)" value={resourceLocation} onChange={(e) => setResourceLocation(e.target.value)} />
            </div>
            <button className="mt-5 w-full rounded-md bg-cyan-500 py-2.5 font-semibold text-slate-950">Add resource</button>
          </form>
        </div>
      )}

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
