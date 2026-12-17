import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { fetchAlerts, fetchDispatch, fetchLayer, updateAlertStatus } from "../api/client";
import type {
  AlertStatus,
  BasemapKey,
  DarkVesselFeature,
  DispatchResponse,
  SummaryResponse,
} from "../types/maritime";

const RISK_COLORS: Record<string, string> = {
  KRITIS: "#ef4444",
  Tinggi: "#f97316",
  Sedang: "#eab308",
  Rendah: "#22c55e",
};

const STATUS_OPTIONS: AlertStatus[] = [
  "Baru",
  "Investigasi",
  "Patroli Dikirim",
  "Selesai",
  "False Alarm",
];

interface CommandMapViewProps {
  summary: SummaryResponse | null;
  visible: boolean;
  requestedWpp?: string;
  requestedRisk?: string;
}

export function CommandMapView({
  summary,
  visible,
  requestedWpp,
  requestedRisk,
}: CommandMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapRef = useRef<L.Layer | null>(null);
  const layersRef = useRef<Record<string, L.LayerGroup>>({});

  const [alerts, setAlerts] = useState<DarkVesselFeature[]>([]);
  const [selected, setSelected] = useState<DarkVesselFeature | null>(null);
  const [dispatch, setDispatch] = useState<DispatchResponse | null>(null);

  const [riskLevel, setRiskLevel] = useState("ALL");
  const [wppCode, setWppCode] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [limit, setLimit] = useState(300);
  const [mpaOnly, setMpaOnly] = useState(false);
  const [hideCoastal, setHideCoastal] = useState(false);
  const [hotspotOnly, setHotspotOnly] = useState(false);
  const [basemapKey, setBasemapKey] = useState<BasemapKey>("esri_dark");

  const [layerState, setLayerState] = useState({
    eez: true,
    outer: true,
    wpp: false,
    mpa: false,
    alki: true,
    bases: true,
    events: true,
  });

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, { preferCanvas: true }).setView([-2.2, 117.5], 5);
    mapRef.current = map;

    const groups: Record<string, L.LayerGroup> = {
      eez: L.layerGroup().addTo(map),
      outer: L.layerGroup().addTo(map),
      wpp: L.layerGroup(),
      mpa: L.layerGroup(),
      alki: L.layerGroup().addTo(map),
      bases: L.layerGroup().addTo(map),
      events: L.layerGroup().addTo(map),
      alerts: L.layerGroup().addTo(map),
      dispatchLine: L.layerGroup().addTo(map),
    };
    layersRef.current = groups;

    void (async () => {
      const [eez, outer, wpp, alki, bases, events, mpa] = await Promise.all([
        fetchLayer("eez"),
        fetchLayer("outer_borders"),
        fetchLayer("wpp"),
        fetchLayer("alki"),
        fetchLayer("patrol_bases"),
        fetchLayer("events"),
        fetchLayer("mpa"),
      ]);

      L.geoJSON(eez, { style: { color: "#0284c7", weight: 1.5, fillOpacity: 0.04 } }).addTo(
        groups.eez
      );
      L.geoJSON(outer, { style: { color: "#f43f5e", weight: 2, dashArray: "6,4" } }).addTo(
        groups.outer
      );
      L.geoJSON(wpp, {
        style: { color: "#64748b", weight: 1, fillOpacity: 0.05 },
        onEachFeature: (f, l) => {
          const p = f.properties as { wpp_code?: string; region_name?: string };
          l.bindTooltip(`${p.wpp_code ?? ""}: ${p.region_name ?? ""}`);
        },
      }).addTo(groups.wpp);
      L.geoJSON(mpa, {
        style: { color: "#10b981", weight: 1, fillColor: "#10b981", fillOpacity: 0.16 },
        onEachFeature: (f, l) => {
          const p = f.properties as { name?: string };
          l.bindTooltip(`MPA: ${p.name || "Kawasan Konservasi"}`);
        },
      }).addTo(groups.mpa);
      L.geoJSON(alki, { style: { color: "#38bdf8", weight: 2.5, opacity: 0.7 } }).addTo(
        groups.alki
      );
      L.geoJSON(bases, {
        pointToLayer: (_f, latlng) =>
          L.circleMarker(latlng, {
            radius: 7,
            color: "#ffffff",
            weight: 1.5,
            fillColor: "#38bdf8",
            fillOpacity: 0.95,
          }),
        onEachFeature: (f, l) => {
          const p = f.properties as { name?: string; agency?: string };
          l.bindPopup(`<b>${p.name ?? ""}</b><br/>${p.agency ?? ""}`);
        },
      }).addTo(groups.bases);
      L.geoJSON(events, {
        pointToLayer: (f, latlng) => {
          const p = f.properties as { event_type?: string };
          const isEnc = p.event_type === "encounter";
          return L.circleMarker(latlng, {
            radius: 5,
            color: isEnc ? "#c084fc" : "#facc15",
            weight: 1.2,
            fillColor: isEnc ? "#a855f7" : "#eab308",
            fillOpacity: 0.75,
          });
        },
        onEachFeature: (f, l) => {
          const p = f.properties as Record<string, string | number>;
          l.bindPopup(
            `<b>Event ${String(p.event_type || "").toUpperCase()}</b><br/>` +
              `Kapal: ${p.vessel_name} (${p.flag})<br/>` +
              `Durasi: ${p.duration_hours} jam | WPP: ${p.wpp_code}<br/>` +
              `Skor: ${p.risk_score} (${p.risk_level})`
          );
        },
      }).addTo(groups.events);
    })();

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (basemapRef.current) {
      map.removeLayer(basemapRef.current);
    }

    let nextLayer: L.Layer;
    if (basemapKey === "esri_sat") {
      nextLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { attribution: "Imagery &copy; Esri | GFW & Marine Regions & BIG", maxZoom: 18 }
      );
    } else if (basemapKey === "esri_ocean") {
      nextLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}",
        { attribution: "Ocean &copy; Esri | GFW & Marine Regions & BIG", maxZoom: 16 }
      );
    } else if (basemapKey === "osm") {
      nextLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap | GFW & Marine Regions & BIG",
        maxZoom: 18,
      });
    } else {
      nextLayer = L.layerGroup([
        L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
          { attribution: "Tiles &copy; Esri | GFW & Marine Regions & BIG", maxZoom: 16 }
        ),
        L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 16 }
        ),
      ]);
    }
    nextLayer.addTo(map);
    basemapRef.current = nextLayer;
  }, [basemapKey]);

  useEffect(() => {
    if (requestedWpp) {
      setWppCode(requestedWpp);
    }
    if (requestedRisk) {
      setRiskLevel(requestedRisk);
    }
  }, [requestedWpp, requestedRisk]);

  useEffect(() => {
    if (visible && mapRef.current) {
      setTimeout(() => mapRef.current?.invalidateSize(), 100);
    }
  }, [visible]);

  const reloadAlerts = async () => {
    const res = await fetchAlerts({
      risk_level: riskLevel,
      wpp_code: wppCode,
      status: statusFilter,
      mpa_only: mpaOnly,
      hide_coastal: hideCoastal,
      hotspot_only: hotspotOnly,
      limit,
    });
    setAlerts(res.features);

    const group = layersRef.current.alerts;
    if (!group) return;
    group.clearLayers();
    L.geoJSON(res as GeoJSON.GeoJsonObject, {
      pointToLayer: (f, latlng) => {
        const p = f.properties as DarkVesselFeature["properties"];
        return L.circleMarker(latlng, {
          radius: p.risk_level === "KRITIS" ? 6.5 : 4.5,
          color: p.is_hotspot ? "#fde047" : "#041322",
          weight: p.is_hotspot ? 1.6 : 1,
          fillColor: RISK_COLORS[p.risk_level] || "#38bdf8",
          fillOpacity: 0.9,
        });
      },
      onEachFeature: (f, l) => {
        l.on("click", () => {
          void handleSelectAlert(f as unknown as DarkVesselFeature);
        });
      },
    }).addTo(group);
  };

  useEffect(() => {
    void reloadAlerts();
  }, [riskLevel, wppCode, statusFilter, mpaOnly, hideCoastal, hotspotOnly, limit]);

  const handleToggleLayer = (key: keyof typeof layerState) => {
    const next = !layerState[key];
    setLayerState((prev) => ({ ...prev, [key]: next }));
    const map = mapRef.current;
    const grp = layersRef.current[key];
    if (!map || !grp) return;
    if (next) map.addLayer(grp);
    else map.removeLayer(grp);
  };

  const handleSelectAlert = async (feat: DarkVesselFeature) => {
    setSelected(feat);
    setDispatch(null);
    const [lon, lat] = feat.geometry.coordinates;
    mapRef.current?.flyTo([lat, lon], 7, { duration: 0.7 });

    const disp = await fetchDispatch(feat.properties.alert_id);
    setDispatch(disp);
    const lineGrp = layersRef.current.dispatchLine;
    if (lineGrp) {
      lineGrp.clearLayers();
      const nearest = disp.nearest_bases[0];
      if (nearest) {
        L.polyline(
          [
            [lat, lon],
            [nearest.base_lat, nearest.base_lon],
          ],
          { color: "#38bdf8", weight: 2, dashArray: "6,6" }
        ).addTo(lineGrp);
      }
    }
  };

  const handleStatusChange = async (alertId: string, nextStatus: AlertStatus) => {
    await updateAlertStatus(alertId, nextStatus);
    await reloadAlerts();
    setSelected((prev) =>
      prev && prev.properties.alert_id === alertId
        ? { ...prev, properties: { ...prev.properties, status: nextStatus } }
        : prev
    );
  };

  const totals = summary?.totals;

  return (
    <section className="command-view" style={{ display: visible ? "flex" : "none" }}>
      <aside className="sidebar">
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="label">Dark Vessel (SAR)</div>
            <div className="val">{totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "-"}</div>
          </div>
          <div className="kpi-card">
            <div className="label">Rasio Dark Nasional</div>
            <div className="val" style={{ color: "var(--tinggi)" }}>
              {totals ? `${totals.overall_dark_ratio_pct}%` : "-"}
            </div>
          </div>
          <div className="kpi-card">
            <div className="label">Alert Kritis / Tinggi</div>
            <div className="val" style={{ color: "var(--kritis)" }}>
              {totals ? `${totals.critical_alerts} / ${totals.high_alerts}` : "-"}
            </div>
          </div>
          <div className="kpi-card">
            <div className="label">Hotspot DBSCAN / MPA</div>
            <div className="val">
              {summary
                ? `${summary.model_info.dbscan_offshore_hotspots} / ${totals?.mpa_intrusions ?? 0}`
                : "-"}
            </div>
          </div>
        </div>

        <div className="filters">
          <select value={riskLevel} onChange={(e) => setRiskLevel(e.target.value)}>
            <option value="ALL">Semua Risiko</option>
            <option value="KRITIS">KRITIS (75–100)</option>
            <option value="Tinggi">Tinggi (55–74)</option>
            <option value="Sedang">Sedang (35–54)</option>
            <option value="Rendah">Rendah (&lt;35)</option>
          </select>

          <select value={wppCode} onChange={(e) => setWppCode(e.target.value)}>
            <option value="ALL">Semua WPP-NRI</option>
            {summary?.wpp_ranking.map((w) => (
              <option key={w.wpp_code} value={w.wpp_code}>
                {w.wpp_code} ({w.dark_vessels})
              </option>
            ))}
          </select>

          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">Semua Status</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            <option value={300}>Tampilkan 300 teratas</option>
            <option value={800}>Tampilkan 800 teratas</option>
            <option value={3500}>Semua titik</option>
          </select>

          <div className="checkbox-stack">
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={hideCoastal}
                  onChange={(e) => setHideCoastal(e.target.checked)}
                />
                Sembunyikan pesisir (&le; 12 NM)
              </label>
              <span>{alerts.length} tampil</span>
            </div>
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={mpaOnly}
                  onChange={(e) => setMpaOnly(e.target.checked)}
                />
                Hanya Kawasan MPA
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={hotspotOnly}
                  onChange={(e) => setHotspotOnly(e.target.checked)}
                />
                Hanya Hotspot DBSCAN
              </label>
            </div>
          </div>
        </div>

        <div className="queue-header">
          <span>ANTREAN PERINGATAN PRIORITAS</span>
          <span style={{ color: "var(--accent)" }}>Hybrid Score &darr;</span>
        </div>

        <div className="alert-list">
          {alerts.slice(0, 150).map((f) => {
            const p = f.properties;
            const isSel = selected?.properties.alert_id === p.alert_id;
            return (
              <div
                key={p.alert_id}
                className={`alert-item ${p.risk_level} ${isSel ? "selected" : ""}`}
                onClick={() => void handleSelectAlert(f)}
              >
                <div className="alert-top">
                  <span>
                    {p.alert_id} • Skor {p.risk_score}
                  </span>
                  <span className={`badge ${p.risk_level}`}>{p.risk_level}</span>
                </div>
                <div className="alert-meta">
                  {p.wpp_code} • {p.date} • <strong>{p.status}</strong>
                  <br />
                  Pantai: {p.dist_shore_nm} NM | Patroli: {p.nearest_base} ({p.nearest_base_nm} NM)
                  <div style={{ marginTop: 3 }}>
                    <span className="mini-tag">Rule {p.rule_score}</span>
                    <span className="mini-tag">ML {Math.round(p.ml_anomaly_score)}</span>
                    {p.is_hotspot && <span className="mini-tag">Hotspot</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      <div className="map-wrap">
        <div ref={mapContainerRef} style={{ width: "100%", height: "100%" }} />

        <div className="layer-box">
          <h4>Peta Dasar (Basemap)</h4>
          <select
            value={basemapKey}
            onChange={(e) => setBasemapKey(e.target.value as BasemapKey)}
            style={{ marginBottom: 10 }}
          >
            <option value="esri_dark">Dark Maritime (Esri)</option>
            <option value="esri_sat">Citra Satelit (Esri)</option>
            <option value="esri_ocean">Peta Laut (Esri Ocean)</option>
            <option value="osm">OpenStreetMap</option>
          </select>

          <h4>Layer Spasial</h4>
          <label>
            <input
              type="checkbox"
              checked={layerState.eez}
              onChange={() => handleToggleLayer("eez")}
            />
            Batas ZEE Indonesia
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.outer}
              onChange={() => handleToggleLayer("outer")}
            />
            Batas Maritim Terluar
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.wpp}
              onChange={() => handleToggleLayer("wpp")}
            />
            Wilayah WPP-NRI (11)
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.mpa}
              onChange={() => handleToggleLayer("mpa")}
            />
            Konservasi MPA (439)
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.alki}
              onChange={() => handleToggleLayer("alki")}
            />
            Koridor Resmi ALKI
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.bases}
              onChange={() => handleToggleLayer("bases")}
            />
            Pangkalan Patroli (8)
          </label>
          <label>
            <input
              type="checkbox"
              checked={layerState.events}
              onChange={() => handleToggleLayer("events")}
            />
            Events Loitering/Encounters
          </label>
        </div>

        {selected && (
          <div className="detail-drawer">
            <div className="detail-head">
              <div>
                <strong>
                  {selected.properties.alert_id} (Hybrid {selected.properties.risk_score}/100)
                </strong>
                <span
                  className={`badge ${selected.properties.risk_level}`}
                  style={{ marginLeft: 8 }}
                >
                  {selected.properties.risk_level}
                </span>
              </div>
              <button
                className="close-btn"
                onClick={() => {
                  setSelected(null);
                  layersRef.current.dispatchLine?.clearLayers();
                }}
              >
                Tutup &#10005;
              </button>
            </div>

            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              {selected.properties.wpp_code} ({selected.properties.region_name}) • Tgl:{" "}
              {selected.properties.date}
            </div>

            <div className="score-split">
              <div className="score-pill">
                <span style={{ color: "var(--muted)" }}>Rule Policy (70%)</span>
                <strong>{selected.properties.rule_score} / 100</strong>
              </div>
              <div className="score-pill">
                <span style={{ color: "var(--muted)" }}>Isolation Forest (30%)</span>
                <strong>{selected.properties.ml_anomaly_score.toFixed(1)} / 100</strong>
              </div>
              <div className="score-pill">
                <span style={{ color: "var(--muted)" }}>Rasio Dark Lokal</span>
                <strong>{selected.properties.local_dark_ratio_pct}%</strong>
              </div>
            </div>

            <ul className="reason-list">
              {selected.properties.risk_reasons
                .split(" • ")
                .filter(Boolean)
                .map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
            </ul>

            <div className="dispatch-box">
              <strong>Rekomendasi Patroli Terdekat (22 knot):</strong>
              <br />
              {dispatch ? (
                dispatch.nearest_bases.map((b, i) => (
                  <div key={b.base_name}>
                    {i + 1}. {b.base_name} — <strong>{b.distance_nm} NM</strong> ({b.distance_km} km)
                    • ETA ~<strong>{b.eta_hours} jam</strong>
                  </div>
                ))
              ) : (
                <span>Menghitung jarak geodesik...</span>
              )}
            </div>

            <div style={{ fontSize: 11, color: "var(--muted)" }}>Ubah Status Penanganan:</div>
            <div className="status-actions">
              {STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  className={`status-btn ${selected.properties.status === st ? "active" : ""}`}
                  onClick={() => void handleStatusChange(selected.properties.alert_id, st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
