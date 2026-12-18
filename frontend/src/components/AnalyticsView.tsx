import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
import type { SummaryResponse } from "../types/maritime";

interface AnalyticsViewProps {
  summary: SummaryResponse | null;
  visible: boolean;
}

export function AnalyticsView({ summary, visible }: AnalyticsViewProps) {
  const wppCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const flagCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wppChartRef = useRef<Chart | null>(null);
  const flagChartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!summary || !visible) return;

    if (wppCanvasRef.current) {
      wppChartRef.current?.destroy();
      wppChartRef.current = new Chart(wppCanvasRef.current, {
        type: "bar",
        data: {
          labels: summary.wpp_ranking.map((w) => w.wpp_code.replace("WPP-NRI ", "WPP ")),
          datasets: [
            {
              label: "Dark Vessels (SAR Unmatched)",
              data: summary.wpp_ranking.map((w) => w.dark_detections),
              backgroundColor: "#e11d48",
            },
            {
              label: "AIS Matched",
              data: summary.wpp_ranking.map((w) => w.ais_matched_detections),
              backgroundColor: "#64748b",
            },
          ],
        },
        options: {
          plugins: { legend: { labels: { color: "#f2f0ea" } } },
          scales: {
            x: { ticks: { color: "#8b8d94" }, grid: { color: "rgba(255,255,255,0.08)" } },
            y: { ticks: { color: "#8b8d94" }, grid: { color: "rgba(255,255,255,0.08)" } },
          },
        },
      });
    }

    if (flagCanvasRef.current) {
      flagChartRef.current?.destroy();
      flagChartRef.current = new Chart(flagCanvasRef.current, {
        type: "doughnut",
        data: {
          labels: summary.event_flags_top10.map((f) => f.flag),
          datasets: [
            {
              data: summary.event_flags_top10.map((f) => f.count),
              backgroundColor: [
                "#38bdf8",
                "#ef4444",
                "#f97316",
                "#eab308",
                "#22c55e",
                "#a855f7",
                "#ec4899",
                "#14b8a6",
                "#64748b",
                "#f43f5e",
              ],
            },
          ],
        },
        options: {
          plugins: {
            legend: { position: "bottom", labels: { color: "#f2f0ea", font: { size: 11 } } },
          },
        },
      });
    }

    return () => {
      wppChartRef.current?.destroy();
      flagChartRef.current?.destroy();
    };
  }, [summary, visible]);

  if (!visible) return null;
  const t = summary?.totals;
  const m = summary?.model_info;

  return (
    <section className="scroll-view">
      <div className="model-banner">
        <strong>Metodologi Hybrid GeoAI SI-BAHARI:</strong>{" "}
        <code>{m?.scoring_formula ?? "-"}</code> •{" "}
        <strong>{m?.dbscan_offshore_hotspots ?? 0}</strong> Klaster Hotspot DBSCAN Lepas Pantai (&gt; 12
        NM, eps 10 NM) • <strong>{m?.coastal_points_exempted_lt12nm ?? 0}</strong> titik pesisir (&le;
        12 NM) diturunkan bobotnya untuk menekan <em>false alarm</em> nelayan lokal.
      </div>

      <div className="analytics-cards">
        <div className="kpi-card">
          <div className="label">Total Deteksi Dark (SAR)</div>
          <div className="val">{t?.dark_detections.toLocaleString("id-ID") ?? "-"}</div>
        </div>
        <div className="kpi-card">
          <div className="label">Deteksi Terpantau AIS</div>
          <div className="val" style={{ color: "var(--accent)" }}>
            {t?.ais_matched_detections.toLocaleString("id-ID") ?? "-"}
          </div>
        </div>
        <div className="kpi-card">
          <div className="label">Alert Sedang / Rendah</div>
          <div className="val" style={{ color: "var(--sedang)" }}>
            {t ? `${t.medium_alerts} / ${t.low_alerts}` : "-"}
          </div>
        </div>
        <div className="kpi-card">
          <div className="label">Zona Frontier (&lt;60 NM)</div>
          <div className="val" style={{ color: "var(--tinggi)" }}>
            {t?.frontier_alerts.toLocaleString("id-ID") ?? "-"}
          </div>
        </div>
        <div className="kpi-card">
          <div className="label">Loitering / Encounters</div>
          <div className="val">{t ? `${t.loitering_count} / ${t.encounters_count}` : "-"}</div>
        </div>
      </div>

      <div className="charts-grid">
        <div className="card">
          <h3>Perbandingan Dark Vessel vs Kapal Terpantau AIS per WPP-NRI</h3>
          <canvas ref={wppCanvasRef} height={115} />
        </div>
        <div className="card">
          <h3>Top Bendera Kapal pada Events (Loitering &amp; Encounters)</h3>
          <canvas ref={flagCanvasRef} height={200} />
        </div>
      </div>

      <div className="card">
        <h3>Peringkat Kerawanan Wilayah Pengelolaan Perikanan (WPP-NRI 571–718)</h3>
        <table>
          <thead>
            <tr>
              <th>WPP</th>
              <th>Wilayah</th>
              <th>Dark Vessels</th>
              <th>AIS Matched</th>
              <th>Rasio Dark</th>
              <th>Intrusi MPA</th>
              <th>Kritis / Tinggi</th>
              <th>Events</th>
              <th>Rata2 Skor</th>
            </tr>
          </thead>
          <tbody>
            {summary?.wpp_ranking.map((w) => (
              <tr key={w.wpp_code}>
                <td>
                  <strong>{w.wpp_code}</strong>
                </td>
                <td>{w.region_name}</td>
                <td>{w.dark_vessels}</td>
                <td>{w.ais_matched_detections}</td>
                <td>
                  <strong style={{ color: w.dark_ratio_pct >= 70 ? "#ef4444" : "#38bdf8" }}>
                    {w.dark_ratio_pct}%
                  </strong>
                </td>
                <td>{w.mpa_intrusions}</td>
                <td>{w.critical_or_high}</td>
                <td>{w.events_count}</td>
                <td>{w.avg_risk_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
