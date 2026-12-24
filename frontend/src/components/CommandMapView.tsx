import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { ChevronDown, ChevronUp, ListFilter, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { fetchAlerts, fetchDispatch, fetchLayer, updateAlertStatus } from "../api/client";
import { DarkSelect } from "./DarkSelect";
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
  const mpaLoadedRef = useRef(false);
  const popupRef = useRef<L.Popup | null>(null);
  const popupContentElRef = useRef<HTMLDivElement>(document.createElement("div"));

  const [alerts, setAlerts] = useState<DarkVesselFeature[]>([]);
  const [selected, setSelected] = useState<DarkVesselFeature | null>(null);
  const [dispatch, setDispatch] = useState<DispatchResponse | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [filterSectionOpen, setFilterSectionOpen] = useState(true);
  const [layerSectionOpen, setLayerSectionOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);

  const [riskLevel, setRiskLevel] = useState("KRITIS_TINGGI");
  const [wppCode, setWppCode] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [limit, setLimit] = useState(10000);
  const [mpaOnly, setMpaOnly] = useState(false);
  const [hideCoastal, setHideCoastal] = useState(false);
  const [hotspotOnly, setHotspotOnly] = useState(false);
  const [basemapKey, setBasemapKey] = useState<BasemapKey>("esri_ocean");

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
    if (!visible || !mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      preferCanvas: true,
      zoomControl: false,
    }).setView([-2.2, 117.5], 5);

    L.control.zoom({ position: "bottomright" }).addTo(map);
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
      selectedRing: L.layerGroup().addTo(map),
    };
    layersRef.current = groups;

    map.on("popupclose", (e) => {
      if (popupRef.current && e.popup === popupRef.current) {
        setSelected(null);
        setDispatch(null);
        setLegendOpen(true);
        layersRef.current.dispatchLine?.clearLayers();
        layersRef.current.selectedRing?.clearLayers();
      }
    });

    void (async () => {
      const [eez, outer, wpp, alki, bases, events] = await Promise.all([
        fetchLayer("eez"),
        fetchLayer("outer_borders"),
        fetchLayer("wpp"),
        fetchLayer("alki"),
        fetchLayer("patrol_bases"),
        fetchLayer("events"),
      ]);

      L.geoJSON(eez, {
        style: { color: "#0369a1", weight: 1.8, fillColor: "#0284c7", fillOpacity: 0.04 },
      }).addTo(groups.eez);

      L.geoJSON(outer, {
        style: { color: "#dc2626", weight: 2.2, dashArray: "6,4" },
      }).addTo(groups.outer);

      L.geoJSON(wpp, {
        style: {
          color: "#7c3aed",
          weight: 2,
          dashArray: "6,4",
          fillColor: "#8b5cf6",
          fillOpacity: 0.09,
        },
        onEachFeature: (f, l) => {
          const p = f.properties as { wpp_code?: string; region_name?: string };
          const code = (p.wpp_code ?? "").replace("WPP-NRI ", "WPP ");
          if (code) {
            l.bindTooltip(code, {
              permanent: true,
              direction: "center",
              className: "wpp-map-label",
            });
          }
          l.bindPopup(
            `<b>${p.wpp_code ?? "WPP-NRI"}</b><br/><span style="font-size:12px">${p.region_name ?? ""}</span>`
          );
        },
      }).addTo(groups.wpp);

      L.geoJSON(alki, {
        style: { color: "#0284c7", weight: 2.6, opacity: 0.85 },
      }).addTo(groups.alki);

      L.geoJSON(bases, {
        pointToLayer: (_f, latlng) =>
          L.circleMarker(latlng, {
            radius: 7,
            color: "#ffffff",
            weight: 2,
            fillColor: "#1d4ed8",
            fillOpacity: 0.96,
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
            color: "#1e293b",
            weight: 1,
            fillColor: isEnc ? "#9333ea" : "#eab308",
            fillOpacity: 0.85,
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

    void reloadAlerts();
  }, [visible]);

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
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
    } else if (basemapKey === "esri_dark") {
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
    } else if (basemapKey === "osm") {
      nextLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap | GFW & Marine Regions & BIG",
        maxZoom: 18,
      });
    } else {
      nextLayer = L.layerGroup([
        L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}",
          { attribution: "Ocean &copy; Esri | GFW & Marine Regions & BIG", maxZoom: 16 }
        ),
        L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 16 }
        ),
      ]);
    }
    nextLayer.addTo(map);
    basemapRef.current = nextLayer;
  }, [basemapKey, visible]);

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
    const group = layersRef.current.alerts;
    if (!group) return;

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

    group.clearLayers();
    for (const feat of [...res.features].reverse()) {
      const [lon, lat] = feat.geometry.coordinates;
      const p = feat.properties;
      const marker = L.circleMarker([lat, lon], {
        radius: p.risk_level === "KRITIS" ? 6.5 : p.risk_level === "Tinggi" ? 5.5 : 4.5,
        color: p.is_hotspot ? "#facc15" : "#0f172a",
        weight: p.is_hotspot ? 1.8 : 1,
        fillColor: RISK_COLORS[p.risk_level] || "#38bdf8",
        fillOpacity: 0.92,
      });
      marker.on("click", () => {
        void handleSelectAlert(feat);
      });
      marker.addTo(group);
    }
  };

  useEffect(() => {
    if (!mapRef.current) return;
    void reloadAlerts();
  }, [riskLevel, wppCode, statusFilter, mpaOnly, hideCoastal, hotspotOnly, limit]);

  const handleToggleLayer = async (key: keyof typeof layerState) => {
    const next = !layerState[key];
    setLayerState((prev) => ({ ...prev, [key]: next }));
    const map = mapRef.current;
    const grp = layersRef.current[key];
    if (!map || !grp) return;

    if (next && key === "mpa" && !mpaLoadedRef.current) {
      mpaLoadedRef.current = true;
      const mpa = await fetchLayer("mpa");
      L.geoJSON(mpa, {
        style: { color: "#059669", weight: 1.2, fillColor: "#10b981", fillOpacity: 0.2 },
        onEachFeature: (f, l) => {
          const p = f.properties as { name?: string };
          l.bindTooltip(`MPA: ${p.name || "Kawasan Konservasi"}`);
        },
      }).addTo(grp);
    }

    if (next) map.addLayer(grp);
    else map.removeLayer(grp);
  };

  const closePopupSelection = () => {
    mapRef.current?.closePopup();
    setSelected(null);
    setDispatch(null);
    layersRef.current.dispatchLine?.clearLayers();
    layersRef.current.selectedRing?.clearLayers();
  };

  const handleSelectAlert = async (feat: DarkVesselFeature) => {
    const map = mapRef.current;
    if (!map) return;

    setLegendOpen(false);
    setControlsOpen(false);
    setSelected(feat);
    setDispatch(null);
    const [lon, lat] = feat.geometry.coordinates;

    const ringGrp = layersRef.current.selectedRing;
    if (ringGrp) {
      ringGrp.clearLayers();
      L.circleMarker([lat, lon], {
        radius: 13,
        color: "#ffffff",
        weight: 2.5,
        fillColor: RISK_COLORS[feat.properties.risk_level] || "#ef4444",
        fillOpacity: 0.28,
        interactive: false,
      }).addTo(ringGrp);
    }

    if (!popupRef.current) {
      popupRef.current = L.popup({
        maxWidth: 370,
        minWidth: 325,
        className: "vessel-bubble-popup",
        closeButton: false,
        autoPanPaddingTopLeft: L.point(20, 80),
        autoPanPaddingBottomRight: L.point(40, 40),
      });
    }

    const targetZoom = Math.max(map.getZoom(), 7);
    map.setView([lat, lon], targetZoom, { animate: false });
    popupRef.current
      .setLatLng([lat, lon])
      .setContent(popupContentElRef.current)
      .openOn(map);

    const disp = await fetchDispatch(feat.properties.alert_id);
    setDispatch(disp);
    requestAnimationFrame(() => {
      popupRef.current?.update();
    });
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
          { color: "#dc2626", weight: 2.4, dashArray: "6,6" }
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
  const activeFilterCount =
    (riskLevel !== "ALL" ? 1 : 0) +
    (wppCode !== "ALL" ? 1 : 0) +
    (statusFilter !== "ALL" ? 1 : 0) +
    (limit !== 10000 ? 1 : 0) +
    (hideCoastal ? 1 : 0) +
    (mpaOnly ? 1 : 0) +
    (hotspotOnly ? 1 : 0);

  const handleResetFilters = () => {
    setRiskLevel("ALL");
    setWppCode("ALL");
    setStatusFilter("ALL");
    setLimit(10000);
    setHideCoastal(false);
    setMpaOnly(false);
    setHotspotOnly(false);
  };

  return (
    <section className="command-view" style={{ display: visible ? "block" : "none" }}>
      <div className="map-wrap">
        <div ref={mapContainerRef} style={{ width: "100%", height: "100%" }} />

        {/* Floating Top-Left HUD: Priority Drawer Toggle + Compact KPIs + Filters */}
        <div className="map-hud-stack">
          <div className="map-hud-top">
            <button
              type="button"
              className={`queue-toggle-btn ${drawerOpen ? "open" : ""}`}
              onClick={() => {
                setDrawerOpen((o) => {
                  const next = !o;
                  if (next) {
                    setControlsOpen(false);
                    setLegendOpen(false);
                  } else if (!selected) {
                    setLegendOpen(true);
                  }
                  return next;
                });
              }}
            >
              <ListFilter size={14} />
              <span>Antrean Prioritas ({alerts.length})</span>
              {drawerOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            <div className="hud-kpi-strip">
              <div className="hud-kpi">
                <span>Dark Vessel</span>
                <strong>{totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "-"}</strong>
              </div>
              <div className="hud-kpi">
                <span>Rasio Dark</span>
                <strong style={{ color: "var(--tinggi)" }}>
                  {totals ? `${totals.overall_dark_ratio_pct}%` : "-"}
                </strong>
              </div>
              <div className="hud-kpi">
                <span>Kritis / Tinggi</span>
                <strong style={{ color: "var(--kritis)" }}>
                  {totals ? `${totals.critical_alerts} / ${totals.high_alerts}` : "-"}
                </strong>
              </div>
              <div className="hud-kpi">
                <span>Hotspot / MPA</span>
                <strong>
                  {summary
                    ? `${summary.model_info.dbscan_offshore_hotspots} / ${totals?.mpa_intrusions ?? 0}`
                    : "-"}
                </strong>
              </div>
            </div>
          </div>

          {/* Collapsible Priority Queue Drawer */}
          {drawerOpen && (
            <aside className={`priority-drawer ${legendOpen ? "legend-expanded" : ""}`}>
              <div className="queue-header">
                <span>ANTREAN PRIORITAS ({alerts.length} tampil)</span>
                <span style={{ color: "var(--accent)" }}>Hybrid Score &darr;</span>
              </div>
              <div className="alert-list">
                {alerts.slice(0, 60).map((f) => {
                  const p = f.properties;
                  const isSel = selected?.properties.alert_id === p.alert_id;
                  return (
                    <div
                      key={p.alert_id}
                      className={`alert-item ${p.risk_level} ${isSel ? "selected" : ""}`}
                      onClick={() => {
                        setDrawerOpen(false);
                        void handleSelectAlert(f);
                      }}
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
          )}
        </div>

        {/* Top-Right Unified Controls & Filters Dropdown */}
        <div className="map-control-wrap">
          <button
            type="button"
            className={`controls-toggle-btn ${controlsOpen ? "open" : ""}`}
            onClick={() => {
              setControlsOpen((o) => {
                const next = !o;
                if (next) setDrawerOpen(false);
                return next;
              });
            }}
          >
            <SlidersHorizontal size={14} />
            <span>Kontrol &amp; Filter</span>
            {activeFilterCount > 0 && (
              <span className="control-badge">{activeFilterCount}</span>
            )}
            {controlsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {controlsOpen && (
            <div className="control-panel">
              {/* Accordion 1: Target Filters */}
              <div className="control-section">
                <button
                  type="button"
                  className="accordion-head"
                  onClick={() => {
                    setFilterSectionOpen((o) => {
                      const next = !o;
                      if (next) setLayerSectionOpen(false);
                      return next;
                    });
                  }}
                >
                  <span className="accordion-title">
                    Filter Target
                    {activeFilterCount > 0 && (
                      <span className="control-badge">{activeFilterCount}</span>
                    )}
                  </span>
                  {filterSectionOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {filterSectionOpen && (
                  <div className="accordion-body">
                    <div className="control-grid-2">
                      <div className="control-field">
                        <label htmlFor="flt-risk">Tingkat Risiko</label>
                        <DarkSelect
                          id="flt-risk"
                          ariaLabel="Filter Risiko"
                          value={riskLevel}
                          onChange={setRiskLevel}
                          options={[
                            { value: "KRITIS_TINGGI", label: "Kritis & Tinggi" },
                            { value: "ALL", label: "Semua Risiko" },
                            { value: "KRITIS", label: "KRITIS (75–100)" },
                            { value: "Tinggi", label: "Tinggi (55–74)" },
                            { value: "Sedang", label: "Sedang (35–54)" },
                            { value: "Rendah", label: "Rendah (<35)" },
                          ]}
                        />
                      </div>

                      <div className="control-field">
                        <label htmlFor="flt-wpp">Wilayah WPP-NRI</label>
                        <DarkSelect
                          id="flt-wpp"
                          ariaLabel="Filter WPP-NRI"
                          value={wppCode}
                          onChange={setWppCode}
                          options={[
                            { value: "ALL", label: "Semua WPP-NRI" },
                            ...(summary?.wpp_ranking.map((w) => ({
                              value: w.wpp_code,
                              label: `${w.wpp_code} (${w.dark_vessels})`,
                            })) ?? []),
                          ]}
                        />
                      </div>

                      <div className="control-field">
                        <label htmlFor="flt-status">Status</label>
                        <DarkSelect
                          id="flt-status"
                          ariaLabel="Filter Status"
                          value={statusFilter}
                          onChange={setStatusFilter}
                          options={[
                            { value: "ALL", label: "Semua Status" },
                            ...STATUS_OPTIONS.map((st) => ({ value: st, label: st })),
                          ]}
                        />
                      </div>

                      <div className="control-field">
                        <label htmlFor="flt-limit">Batas Titik</label>
                        <DarkSelect
                          id="flt-limit"
                          ariaLabel="Batas Titik"
                          value={String(limit)}
                          onChange={(val) => setLimit(Number(val))}
                          options={[
                            {
                              value: "10000",
                              label: `Semua (${totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "Semua"})`,
                            },
                            { value: "800", label: "800 teratas" },
                            { value: "300", label: "300 teratas" },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="control-checks">
                      <label>
                        <input
                          type="checkbox"
                          checked={hideCoastal}
                          onChange={(e) => setHideCoastal(e.target.checked)}
                        />
                        Sembunyikan pesisir &le;12 NM
                      </label>
                      <div className="control-checks-row">
                        <label>
                          <input
                            type="checkbox"
                            checked={mpaOnly}
                            onChange={(e) => setMpaOnly(e.target.checked)}
                          />
                          Hanya MPA
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={hotspotOnly}
                            onChange={(e) => setHotspotOnly(e.target.checked)}
                          />
                          Hanya Hotspot
                        </label>
                      </div>
                    </div>

                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        className="reset-filter-btn"
                        onClick={handleResetFilters}
                      >
                        <RotateCcw size={12} />
                        Reset Filter
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Accordion 2: Basemap & Spatial Layers */}
              <div className="control-section">
                <button
                  type="button"
                  className="accordion-head"
                  onClick={() => {
                    setLayerSectionOpen((o) => {
                      const next = !o;
                      if (next) setFilterSectionOpen(false);
                      return next;
                    });
                  }}
                >
                  <span className="accordion-title">Peta Dasar &amp; Layer</span>
                  {layerSectionOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {layerSectionOpen && (
                  <div className="accordion-body">
                    <div className="control-field">
                      <label htmlFor="flt-basemap">Peta Dasar (Basemap)</label>
                      <DarkSelect
                        id="flt-basemap"
                        ariaLabel="Peta Dasar (Basemap)"
                        value={basemapKey}
                        onChange={(val) => setBasemapKey(val as BasemapKey)}
                        options={[
                          { value: "esri_ocean", label: "Peta Laut (Esri Ocean)" },
                          { value: "osm", label: "OpenStreetMap" },
                          { value: "esri_sat", label: "Citra Satelit (Esri)" },
                          { value: "esri_dark", label: "Dark Maritime (Esri)" },
                        ]}
                      />
                    </div>

                    <div className="control-checks">
                      <span className="control-sublabel">Layer Spasial</span>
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
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom-Left Map Legend */}
        <div className="map-legend">
          <button
            type="button"
            className="legend-head"
            onClick={() => setLegendOpen((o) => !o)}
          >
            <span>LEGENDA PETA &amp; SKOR RISIKO</span>
            <span>{legendOpen ? "−" : "+"}</span>
          </button>

          {legendOpen && (
            <div className="legend-body">
              <div className="legend-grid">
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#ef4444" }} />
                  KRITIS (75–100)
                </span>
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#f97316" }} />
                  Tinggi (55–74)
                </span>
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#eab308" }} />
                  Sedang (35–54)
                </span>
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#22c55e" }} />
                  Rendah (0–34)
                </span>
              </div>

              <div className="legend-divider" />

              <div className="legend-grid">
                <span className="legend-item">
                  <span className="leg-dot ring-yellow" style={{ background: "#ef4444" }} />
                  Hotspot DBSCAN
                </span>
                <span className="legend-item">
                  <span className="leg-dot ring-white" style={{ background: "#1d4ed8" }} />
                  Pangkalan Patroli
                </span>
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#9333ea" }} />
                  Encounter Kapal
                </span>
                <span className="legend-item">
                  <span className="leg-dot" style={{ background: "#eab308" }} />
                  Loitering
                </span>
                <span className="legend-item">
                  <span className="leg-line dashed-red" />
                  Batas Luar ZEE
                </span>
                <span className="legend-item">
                  <span className="leg-line solid-blue" />
                  Koridor ALKI
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Pointing Bubble Popup Portal */}
        {selected &&
          createPortal(
            <div className="bubble-card">
              <div className="bubble-head">
                <div className="bubble-title-group">
                  <strong>{selected.properties.alert_id}</strong>
                  <span className="bubble-score">
                    Skor {selected.properties.risk_score}/100
                  </span>
                  <span className={`badge ${selected.properties.risk_level}`}>
                    {selected.properties.risk_level}
                  </span>
                </div>
                <button
                  type="button"
                  className="bubble-close"
                  onClick={closePopupSelection}
                  aria-label="Tutup detail"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="bubble-sub">
                {selected.properties.wpp_code} ({selected.properties.region_name}) •{" "}
                {selected.properties.date}
              </div>

              <div className="score-split">
                <div className="score-pill">
                  <span>Rule (70%)</span>
                  <strong>{selected.properties.rule_score}</strong>
                </div>
                <div className="score-pill">
                  <span>ML (30%)</span>
                  <strong>{selected.properties.ml_anomaly_score.toFixed(1)}</strong>
                </div>
                <div className="score-pill">
                  <span>Dark Lokal</span>
                  <strong>{selected.properties.local_dark_ratio_pct}%</strong>
                </div>
              </div>

              <ul className="reason-list">
                {selected.properties.risk_reasons
                  .split(" • ")
                  .filter(Boolean)
                  .slice(0, 3)
                  .map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
              </ul>

              <div className="dispatch-box">
                <strong>Patroli Terdekat (22 kt):</strong>{" "}
                {dispatch ? (
                  dispatch.nearest_bases.slice(0, 1).map((b) => (
                    <span key={b.base_name}>
                      {b.base_name} — <strong>{b.distance_nm} NM</strong> (ETA ~
                      <strong>{b.eta_hours} jam</strong>)
                    </span>
                  ))
                ) : (
                  <span>Menghitung jarak...</span>
                )}
              </div>

              <div className="bubble-status-label">Ubah Status Penanganan:</div>
              <div className="status-actions">
                {STATUS_OPTIONS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`status-btn ${selected.properties.status === st ? "active" : ""}`}
                    onClick={() => void handleStatusChange(selected.properties.alert_id, st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>,
            popupContentElRef.current
          )}
      </div>
    </section>
  );
}
