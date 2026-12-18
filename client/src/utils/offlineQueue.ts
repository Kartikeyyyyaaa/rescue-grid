export interface QueuedReportPayload {
  title: string;
  description: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
}

export interface QueuedReport extends QueuedReportPayload {
  localId: string;
  queuedAt: string;
}

const QUEUE_KEY = "rescue_grid_offline_reports";

export function getQueuedReports(): QueuedReport[] {
  try {
    const stored = localStorage.getItem(QUEUE_KEY);
    return stored ? (JSON.parse(stored) as QueuedReport[]) : [];
  } catch {
    return [];
  }
}

export function queueReport(payload: QueuedReportPayload): QueuedReport {
  const report: QueuedReport = {
    ...payload,
    localId: typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    queuedAt: new Date().toISOString(),
  };
  const reports = getQueuedReports();
  localStorage.setItem(QUEUE_KEY, JSON.stringify([...reports, report]));
  return report;
}

export function removeQueuedReport(localId: string): void {
  localStorage.setItem(
    QUEUE_KEY,
    JSON.stringify(getQueuedReports().filter((report) => report.localId !== localId)),
  );
}

export function clearQueuedReports(): void {
  localStorage.removeItem(QUEUE_KEY);
}
