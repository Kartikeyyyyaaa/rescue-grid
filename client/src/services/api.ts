import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3001",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("rescue-grid-token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const getResponders = () => api.get("/api/users/responders");
export const updateAvailability = (availability: "AVAILABLE" | "BUSY" | "OFFLINE") =>
  api.patch("/api/users/me/availability", { availability });
export const assignIncident = (incidentId: string, responderId: string) =>
  api.patch(`/api/incidents/${incidentId}/assign`, { assignedTo: responderId });

export const getResources = () => api.get("/api/resources");
export const createResource = (resource: {
  name: string;
  type: string;
  quantity: number;
  availableQuantity: number;
  status?: string;
  location?: string;
}) => api.post("/api/resources", resource);
export const updateResource = (id: string, updates: Record<string, unknown>) =>
  api.patch(`/api/resources/${id}`, updates);
export const deleteResource = (id: string) => api.delete(`/api/resources/${id}`);
export const allocateResource = (incidentId: string, resourceId: string, quantity: number) =>
  api.post(`/api/incidents/${incidentId}/resources`, { resourceId, quantity });

export const getAnalytics = () => api.get("/api/incidents/analytics");
