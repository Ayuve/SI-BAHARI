export type RiskLevel = "KRITIS" | "Tinggi" | "Sedang" | "Rendah";
export type AlertStatus = "Baru" | "Investigasi" | "Patroli Dikirim" | "Selesai" | "False Alarm";
export type BasemapKey = "esri_dark" | "esri_sat" | "esri_ocean" | "osm";
export type TabKey = "home" | "map" | "analytics" | "cv";

export interface WppStat {
  wpp_code: string;
  wpp_id: string;
  region_name: string;
  dark_vessels: number;
  dark_detections: number;
  ais_matched_detections: number;
  dark_ratio_pct: number;
  mpa_intrusions: number;
  critical_or_high: number;
  avg_risk_score: number;
  events_count: number;
}

export interface SummaryResponse {
  period: string;
  model_info: {
    scoring_formula: string;
    dbscan_offshore_hotspots: number;
    coastal_points_exempted_lt12nm: number;
  };
  totals: {
    dark_vessel_points: number;
    dark_detections: number;
    ais_matched_detections: number;
    overall_dark_ratio_pct: number;
    critical_alerts: number;
    high_alerts: number;
    medium_alerts: number;
    low_alerts: number;
    mpa_intrusions: number;
    outside_alki: number;
    frontier_alerts: number;
    events_total: number;
    encounters_count: number;
    loitering_count: number;
  };
  wpp_ranking: WppStat[];
  daily_trend: { date: string; points: number; detections: number }[];
  event_flags_top10: { flag: string; count: number }[];
}

export interface DarkVesselProperties {
  alert_id: string;
  date: string;
  detections: number;
  lat: number;
  lon: number;
  wpp_code: string;
  wpp_id: string;
  region_name: string;
  in_mpa: boolean;
  mpa_name: string;
  outside_alki: boolean;
  is_frontier: boolean;
  is_coastal: boolean;
  is_hotspot: boolean;
  dbscan_cluster: number;
  dist_shore_nm: number;
  dist_eez_nm: number;
  dist_alki_nm: number;
  local_dark_ratio_pct: number;
  nearest_event_km: number;
  nearest_base: string;
  nearest_base_nm: number;
  patrol_eta_hours: number;
  rule_score: number;
  ml_anomaly_score: number;
  risk_score: number;
  risk_level: RiskLevel;
  risk_reasons: string;
  status: AlertStatus;
}

export interface DarkVesselFeature {
  type: "Feature";
  properties: DarkVesselProperties;
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
}

export interface AlertsResponse {
  type: "FeatureCollection";
  total_returned: number;
  features: DarkVesselFeature[];
}

export interface PatrolBaseOption {
  base_name: string;
  agency: string;
  base_lon: number;
  base_lat: number;
  distance_nm: number;
  distance_km: number;
  eta_hours: number;
}

export interface DispatchResponse {
  alert_id: string;
  target: { lon: number; lat: number };
  nearest_bases: PatrolBaseOption[];
}

export interface CvFeatureProps {
  kind: "ship_candidate" | "oil_spill_candidate";
  id: string;
  area_px: number;
  est_length_m?: number;
  snr_db?: number;
  lat?: number;
  lon?: number;
  area_km2?: number;
  elongation?: number;
}

export interface CvScanResult {
  scan_id: string;
  filename: string;
  shape: [number, number];
  pixel_resolution_m: number;
  sea_median_db: number;
  bounds_wgs84: [[number, number], [number, number]];
  preview_url: string;
  counts: {
    ship_candidates: number;
    oil_spill_candidates: number;
  };
  note: string;
  geojson: {
    type: "FeatureCollection";
    features: Array<{
      type: "Feature";
      properties: CvFeatureProps;
      geometry: { type: string; coordinates: unknown };
    }>;
  };
}

export interface CvModelEvalMetrics {
  raw_ship_detections: number;
  pred_001deg_cells: number;
  gfw_ref_cells: number;
  matched_cells_tp: number;
  false_positive_cells: number;
  missed_gfw_cells_fn: number;
  precision: number;
  recall: number;
  f1_score: number;
}

export interface CvBenchmarkReport {
  bbox: number[];
  dates: Record<
    string,
    {
      gfw_ref_cells: number;
      models: Record<string, CvModelEvalMetrics>;
    }
  >;
}
