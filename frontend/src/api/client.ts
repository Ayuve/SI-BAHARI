import type {
  AlertsResponse,
  AlertStatus,
  CvBenchmarkReport,
  CvScanResult,
  DispatchResponse,
  SummaryResponse,
} from "../types/maritime";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

/** Resolve relative `/api/...` paths against an optional remote backend origin. */
export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(buildApiUrl(path), init);
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${text}`);
  }
  return (await resp.json()) as T;
}

export function fetchSummary(): Promise<SummaryResponse> {
  return requestJson<SummaryResponse>("/api/summary");
}

export function fetchLayer(name: string): Promise<GeoJSON.GeoJsonObject> {
  return requestJson<GeoJSON.GeoJsonObject>(`/api/layers/${name}`);
}

export function fetchAlerts(params: {
  risk_level: string;
  wpp_code: string;
  status: string;
  mpa_only: boolean;
  hide_coastal: boolean;
  hotspot_only: boolean;
  limit: number;
}): Promise<AlertsResponse> {
  const qs = new URLSearchParams({
    risk_level: params.risk_level,
    wpp_code: params.wpp_code,
    status: params.status,
    mpa_only: String(params.mpa_only),
    hide_coastal: String(params.hide_coastal),
    hotspot_only: String(params.hotspot_only),
    limit: String(params.limit),
  });
  return requestJson<AlertsResponse>(`/api/alerts?${qs.toString()}`);
}

export function updateAlertStatus(
  alertId: string,
  status: AlertStatus,
  note = ""
): Promise<{ alert_id: string; status: AlertStatus }> {
  return requestJson(`/api/alerts/${alertId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, note }),
  });
}

export function fetchDispatch(alertId: string): Promise<DispatchResponse> {
  return requestJson<DispatchResponse>(`/api/alerts/${alertId}/dispatch`);
}

export function fetchCvBenchmark(): Promise<CvBenchmarkReport> {
  return requestJson<CvBenchmarkReport>("/api/cv/benchmark");
}

export function scanSampleSar(shipSnrDb: number, oilDropDb: number): Promise<CvScanResult> {
  const fd = new FormData();
  fd.append("ship_snr_db", String(shipSnrDb));
  fd.append("oil_drop_db", String(oilDropDb));
  return requestJson<CvScanResult>("/api/cv/scan-sample", { method: "POST", body: fd });
}

export function scanUploadSar(
  file: File,
  shipSnrDb: number,
  oilDropDb: number
): Promise<CvScanResult> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("ship_snr_db", String(shipSnrDb));
  fd.append("oil_drop_db", String(oilDropDb));
  return requestJson<CvScanResult>("/api/cv/scan-upload", { method: "POST", body: fd });
}
