import { CircleMarker, MapContainer, Popup, TileLayer, useMapEvents } from "react-leaflet";
import type { Incident, Severity } from "../types";

const severityColors: Record<Severity, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#eab308",
  LOW: "#22c55e",
};

function personName(person: Incident["reportedBy"] | Incident["assignedTo"]): string {
  if (!person) return "Unassigned";
  if (typeof person === "string") return person;
  return person.name;
}

function MapClickHandler({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(event) {
      onClick?.(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function IncidentMap({
  incidents,
  onMapClick,
}: {
  incidents: Incident[];
  onMapClick?: (lat: number, lng: number) => void;
}) {
  return (
    <MapContainer center={[20.5937, 78.9629]} zoom={5} className="h-full w-full">
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapClickHandler onClick={onMapClick} />
      {incidents.map((incident) => (
        <CircleMarker
          key={incident._id}
          center={[incident.location.lat, incident.location.lng]}
          radius={10}
          pathOptions={{ color: severityColors[incident.severity], fillColor: severityColors[incident.severity], fillOpacity: 0.8 }}
        >
          <Popup>
            <div className="min-w-52 text-slate-900">
              <h3 className="font-bold">{incident.title}</h3>
              <p className="my-1">{incident.description}</p>
              <p><b>Severity:</b> {incident.severity}</p>
              <p><b>Status:</b> {incident.status}</p>
              <p><b>Reporter:</b> {personName(incident.reportedBy)}</p>
              <p><b>Assignee:</b> {personName(incident.assignedTo)}</p>
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
