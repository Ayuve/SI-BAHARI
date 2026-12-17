import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { SummaryResponse, TabKey } from "../types/maritime";

interface HomeViewProps {
  summary: SummaryResponse | null;
  visible: boolean;
  onNavigate: (tab: TabKey, wppFilter?: string, riskFilter?: string) => void;
}

export function HomeView({ summary, visible, onNavigate }: HomeViewProps) {
  const [quickWpp, setQuickWpp] = useState("ALL");
  const [quickRisk, setQuickRisk] = useState("ALL");
  const [quickMode, setQuickMode] = useState<"map" | "cv" | "analytics">("map");

  if (!visible) return null;

  const totals = summary?.totals;
  const topWpps = summary?.wpp_ranking.slice(0, 3) ?? [];

  const handleQuickLaunch = () => {
    if (quickMode === "map") {
      onNavigate("map", quickWpp, quickRisk);
    } else {
      onNavigate(quickMode);
    }
  };

  return (
    <section className="scroll-view home-page">
      {/* Hero Banner dengan Foto Nyata */}
      <div className="hero-banner">
        <div className="hero-banner-content">
          <h2 className="hero-headline">
            Pantau Aktivitas Kapal Gelap di Perairan ZEE Indonesia
          </h2>
          <p className="hero-desc">
            Integrasi citra radar satelit Sentinel-1, sinyal AIS, dan batas maritim nasional untuk
            mengidentifikasi potensi pelanggaran wilayah laut secara terstruktur.
          </p>
          <div className="hero-cta-row">
            <button className="hero-btn-primary" onClick={() => onNavigate("map")}>
              Buka Peta Pantau <ArrowRight size={15} />
            </button>
            <button className="hero-btn-ghost" onClick={() => onNavigate("cv")}>
              Uji Scan Citra SAR
            </button>
          </div>
        </div>
      </div>

      {/* Floating Search / Quick Filter Bar */}
      <div className="floating-search-bar">
        <div className="bar-field">
          <label>Wilayah Perairan</label>
          <select value={quickWpp} onChange={(e) => setQuickWpp(e.target.value)}>
            <option value="ALL">Seluruh ZEE Indonesia</option>
            {summary?.wpp_ranking.map((w) => (
              <option key={w.wpp_code} value={w.wpp_code}>
                {w.wpp_code} ({w.dark_vessels})
              </option>
            ))}
          </select>
        </div>

        <div className="bar-divider" />

        <div className="bar-field">
          <label>Tingkat Risiko</label>
          <select value={quickRisk} onChange={(e) => setQuickRisk(e.target.value)}>
            <option value="ALL">Semua Risiko</option>
            <option value="KRITIS">Kritis (75–100)</option>
            <option value="Tinggi">Tinggi (55–74)</option>
            <option value="Sedang">Sedang (35–54)</option>
          </select>
        </div>

        <div className="bar-divider" />

        <div className="bar-field">
          <label>Tampilan</label>
          <select
            value={quickMode}
            onChange={(e) => setQuickMode(e.target.value as "map" | "cv" | "analytics")}
          >
            <option value="map">Peta Interaktif</option>
            <option value="analytics">Analitik Wilayah</option>
            <option value="cv">Scan Citra SAR</option>
          </select>
        </div>

        <button className="bar-go-btn" onClick={handleQuickLaunch}>
          Tampilkan
        </button>
      </div>

      <div className="home-container">
        {/* Split Showcase: Foto Peta Nyata ZEE Kiri + Profil SI-BAHARI Kanan */}
        <div className="split-showcase">
          <div className="map-showcase-card">
            <img
              src="/zee-preview.png"
              alt="Peta ZEE Indonesia dan sebaran dark vessel SI-BAHARI"
              className="zee-preview-img"
            />
          </div>

          <div className="showcase-copy">
            <h2>SI-BAHARI</h2>
            <p>
              Platform pemantauan maritim yang menyaring deteksi kapal tanpa AIS di laut lepas dari
              lalu lintas nelayan pesisir. Data radar Sentinel-1 dipadukan dengan batas resmi ZEE,
              kawasan konservasi laut, dan jalur pelayaran ALKI untuk menentukan prioritas patroli.
            </p>

            <div className="showcase-metrics">
              <div className="showcase-metric-item">
                <strong>
                  {totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "3.079"}
                </strong>
                <span>Titik Dark Vessel</span>
              </div>
              <div className="showcase-metric-item">
                <strong>{summary?.model_info.dbscan_offshore_hotspots ?? 46}</strong>
                <span>Hotspot Lepas Pantai</span>
              </div>
              <div className="showcase-metric-item">
                <strong>0.817</strong>
                <span>F1-Score Deteksi SAR</span>
              </div>
            </div>

            <button className="hero-btn-primary" onClick={() => onNavigate("map")}>
              Masuk ke Peta <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* 3 Kartu Wilayah Fokus */}
        <div>
          <div className="section-center-head">
            <h3>Wilayah Pengawasan Prioritas</h3>
            <p>Tiga wilayah WPP-NRI dengan konsentrasi peringatan tertinggi pada periode pengamatan</p>
          </div>
          <div className="pillar-grid">
            {topWpps.map((w) => (
              <div key={w.wpp_code} className="focus-card">
                <div>
                  <div className="focus-top">
                    <strong>{w.wpp_code}</strong>
                    <span className="focus-count">{w.critical_or_high} prioritas</span>
                  </div>
                  <div className="focus-region">{w.region_name}</div>
                </div>
                <div className="focus-metrics">
                  <span>Dark: {w.dark_vessels}</span>
                  <span>Rasio: {w.dark_ratio_pct}%</span>
                  <span>MPA: {w.mpa_intrusions}</span>
                </div>
                <button
                  className="focus-btn"
                  onClick={() => onNavigate("map", w.wpp_code, "ALL")}
                >
                  Lihat di Peta
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
