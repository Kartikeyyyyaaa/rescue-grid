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
