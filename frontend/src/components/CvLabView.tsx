import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { buildApiUrl, fetchCvBenchmark, scanSampleSar, scanUploadSar } from "../api/client";
import type { CvBenchmarkReport, CvScanResult } from "../types/maritime";

interface CvLabViewProps {
  visible: boolean;
}

export function CvLabView({ visible }: CvLabViewProps) {
  const cvMapRef = useRef<L.Map | null>(null);
  const cvMapElRef = useRef<HTMLDivElement | null>(null);
  const cvOverlayRef = useRef<L.LayerGroup | null>(null);

  const [snrDb, setSnrDb] = useState(13.0);
  const [oilDb, setOilDb] = useState(5.5);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CvScanResult | null>(null);
  const [benchmark, setBenchmark] = useState<CvBenchmarkReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void fetchCvBenchmark()
      .then(setBenchmark)
      .catch(() => setBenchmark(null));
  }, []);

  useEffect(() => {
    if (!cvMapElRef.current || cvMapRef.current) return;
    const m = L.map(cvMapElRef.current, { preferCanvas: true }).setView([1.2, 103.95], 11);
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Imagery &copy; Esri", maxZoom: 18 }
    ).addTo(m);
    cvMapRef.current = m;
    cvOverlayRef.current = L.layerGroup().addTo(m);

    return () => {
      m.remove();
      cvMapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (visible && cvMapRef.current) {
      setTimeout(() => cvMapRef.current?.invalidateSize(), 100);
    }
  }, [visible]);

  const applyResultToMap = (res: CvScanResult) => {
    setResult(res);
    const map = cvMapRef.current;
    const grp = cvOverlayRef.current;
    if (!map || !grp) return;

    grp.clearLayers();
    if (res.bounds_wgs84) {
      L.rectangle(res.bounds_wgs84, { color: "#38bdf8", weight: 1.5, fillOpacity: 0.05 }).addTo(
        grp
      );
      map.fitBounds(res.bounds_wgs84);
    }

    L.geoJSON(res.geojson as unknown as GeoJSON.GeoJsonObject, {
      pointToLayer: (_f, latlng) =>
        L.circleMarker(latlng, {
          radius: 5,
          color: "#ef4444",
          weight: 1.5,
          fillColor: "#ef4444",
          fillOpacity: 0.85,
        }),
      style: (f) =>
        (f?.properties as { kind?: string })?.kind === "oil_spill_candidate"
          ? { color: "#f97316", weight: 2, fillColor: "#f97316", fillOpacity: 0.35 }
          : {},
      onEachFeature: (f, l) => {
        const p = f.properties as {
          kind: string;
          id: string;
          est_length_m?: number;
          snr_db?: number;
          area_km2?: number;
          elongation?: number;
        };
        l.bindPopup(
          p.kind === "ship_candidate"
            ? `<b>${p.id}</b><br/>Est. Panjang: ${p.est_length_m} m<br/>SNR: ${p.snr_db} dB`
            : `<b>${p.id}</b><br/>Luas: ${p.area_km2} km&sup2;<br/>Elongasi: ${p.elongation}x`
        );
      },
    }).addTo(grp);
  };

  const handleScanSample = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await scanSampleSar(snrDb, oilDb);
      applyResultToMap(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memindai sampel.");
    } finally {
      setLoading(false);
    }
  };

  const handleScanUpload = async () => {
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setErrorMsg("Pilih file GeoTIFF (.tif / .tiff) terlebih dahulu.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await scanUploadSar(file, snrDb, oilDb);
      applyResultToMap(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah & memindai file.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="scroll-view" style={{ display: visible ? "flex" : "none" }}>
      <div className="cv-grid">
        <div className="card">
          <h3>Lab Computer Vision Citra SAR</h3>
          <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.5, marginTop: 0 }}>
            Detektor adaptif berbasis desibel (<strong>CFAR-inspired</strong>) +{" "}
            <strong>Vector Land Mask Natural Earth 1:10m</strong> (buffer pantai 250 m) untuk
            mendeteksi kandidat kapal &amp; anomali gelap (<em>oil spill</em>) pada Sentinel-1
            GeoTIFF.
          </p>

          <label style={{ fontSize: 12, display: "block", marginTop: 10 }}>
            Ambang Kapal (SNR dB): <strong>{snrDb.toFixed(1)} dB</strong>
            <input
              type="range"
              min={7}
              max={16}
              step={0.5}
              value={snrDb}
              onChange={(e) => setSnrDb(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>

          <label style={{ fontSize: 12, display: "block", marginTop: 10 }}>
            Ambang Oil Spill (Drop dB): <strong>{oilDb.toFixed(1)} dB</strong>
            <input
              type="range"
              min={3.5}
              max={9}
              step={0.5}
              value={oilDb}
              onChange={(e) => setOilDb(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>

          <button className="btn-primary" disabled={loading} onClick={() => void handleScanSample()}>
            {loading ? "Memproses..." : "Scan Sampel Sentinel-1 Batam (917 KB)"}
          </button>

          <hr style={{ borderColor: "var(--border)", margin: "14px 0" }} />

          <label style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
            Atau Upload Potongan GeoTIFF (.tif) Sendiri (maks 25 MB):
          </label>
          <input ref={fileInputRef} type="file" accept=".tif,.tiff" />
          <button
            className="btn-secondary"
            disabled={loading}
            onClick={() => void handleScanUpload()}
          >
            Upload &amp; Scan GeoTIFF
          </button>

          {errorMsg && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--kritis)" }}>{errorMsg}</div>
          )}

          {result && (
            <div style={{ marginTop: 12, fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
              <strong>File:</strong> {result.filename} ({result.shape[0]}&times;{result.shape[1]}{" "}
              px, ~{result.pixel_resolution_m} m/px)
              <br />
              <strong>Median Laut Terbuka:</strong> {result.sea_median_db} dB
              <br />
              <strong>Kandidat Kapal:</strong> {result.counts.ship_candidates} |{" "}
              <strong>Kandidat Oil Spill:</strong> {result.counts.oil_spill_candidates}
            </div>
          )}
        </div>

        <div className="card">
          <h3>Overlay Deteksi SAR (Merah = Kapal, Oranye = Oil Spill)</h3>
          {result ? (
            <img
              className="cv-preview-img"
              src={`${buildApiUrl(result.preview_url)}?t=${result.scan_id}`}
              alt="Hasil deteksi citra SAR"
            />
          ) : (
            <div
              className="cv-preview-img"
              style={{ display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}
            >
              Klik &ldquo;Scan Sampel Sentinel-1 Batam&rdquo; untuk melihat hasil overlay.
            </div>
          )}
        </div>

        <div className="card">
          <h3>Proyeksi Spasial Deteksi CV ke Citra Satelit</h3>
          <div className="cv-map-box">
            <div ref={cvMapElRef} style={{ width: "100%", height: "100%" }} />
          </div>
        </div>
      </div>

      {benchmark && (
        <div className="card">
          <h3>Validasi Kuantitatif Model CV vs Referensi Deep Learning Global Fishing Watch</h3>
          <table>
            <thead>
              <tr>
                <th>Lintasan Sentinel-1</th>
                <th>Model Deteksi</th>
                <th>Deteksi</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1-Score</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(benchmark.dates).flatMap(([dateStr, info]) =>
                Object.entries(info.models).map(([modelName, m]) => (
                  <tr key={`${dateStr}-${modelName}`}>
                    <td>
                      {dateStr} ({info.gfw_ref_cells} sel GFW)
                    </td>
                    <td>
                      <strong>{modelName}</strong>
                    </td>
                    <td>{m.raw_ship_detections}</td>
                    <td>{m.precision.toFixed(3)}</td>
                    <td>{m.recall.toFixed(3)}</td>
                    <td>
                      <strong
                        style={{
                          color: m.f1_score >= 0.79 ? "var(--rendah)" : "var(--muted)",
                        }}
                      >
                        {m.f1_score.toFixed(3)}
                      </strong>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h3>Daftar Objek Terdeteksi dari Pemindaian Terakhir</h3>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Jenis</th>
              <th>Koordinat / Luas</th>
              <th>Detail (Panjang / SNR / Elongasi)</th>
            </tr>
          </thead>
          <tbody>
            {result ? (
              result.geojson.features.slice(0, 60).map((f) => {
                const p = f.properties;
                const isShip = p.kind === "ship_candidate";
                return (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.id}</strong>
                    </td>
                    <td>{isShip ? "Kandidat Kapal" : "Kandidat Oil Spill"}</td>
                    <td>{isShip ? `${p.lat}, ${p.lon}` : `${p.area_km2} km²`}</td>
                    <td>
                      {isShip
                        ? `Panjang ~${p.est_length_m} m | SNR ${p.snr_db} dB`
                        : `Elongasi ${p.elongation}x (${p.area_px} px)`}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} style={{ color: "var(--muted)" }}>
                  Belum ada pemindaian dijalankan pada sesi ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
