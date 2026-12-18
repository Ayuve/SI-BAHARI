import { useState } from "react";
import {
  Activity,
  Anchor,
  ArrowRight,
  CheckCircle2,
  Crosshair,
  Globe2,
  Play,
  Radar,
  ShieldAlert,
} from "lucide-react";
import type { SummaryResponse, TabKey } from "../types/maritime";

interface HomeViewProps {
  summary: SummaryResponse | null;
  visible: boolean;
  onNavigate: (tab: TabKey, wppFilter?: string, riskFilter?: string) => void;
}

export function HomeView({ summary, visible, onNavigate }: HomeViewProps) {
  const [quickWpp, setQuickWpp] = useState("ALL");
  const [quickRisk, setQuickRisk] = useState("ALL");

  if (!visible) return null;

  const totals = summary?.totals;
  const topWpps = summary?.wpp_ranking.slice(0, 3) ?? [];

  const pillars = [
    {
      icon: Radar,
      tone: "red",
      title: "Deteksi Dark Vessel",
      desc: "Menemukan kapal yang mematikan transponder AIS lewat pemindaian radar satelit Sentinel-1.",
      tab: "map" as TabKey,
    },
    {
      icon: Globe2,
      tone: "blue",
      title: "Pemetaan ZEE & ALKI",
      desc: "Memeriksa posisi kapal terhadap 49 segmen batas luar ZEE, 11 WPP-NRI, dan koridor ALKI.",
      tab: "map" as TabKey,
    },
    {
      icon: ShieldAlert,
      tone: "amber",
      title: "Skor Risiko GeoAI",
      desc: "Menggabungkan aturan maritim, klaster DBSCAN lepas pantai, dan jarak ke pangkalan patroli.",
      tab: "analytics" as TabKey,
    },
    {
      icon: Crosshair,
      tone: "emerald",
      title: "Scan Citra Satelit",
      desc: "Menguji langsung potongan file GeoTIFF untuk mendeteksi kandidat kapal dan oil spill.",
      tab: "cv" as TabKey,
    },
  ];

  return (
    <section className="scroll-view home-page">
      {/* Hero with Natural Dark Ocean Photo */}
      <div className="hero-stage">
        <div className="hero-main">
          <div className="hero-copy">
            <span className="hero-pill">
              <Anchor size={12} /> Sentinel-1 SAR &amp; AIS Monitoring · ZEE Indonesia
            </span>

            <h2 className="hero-headline">
              Pantau Kedaulatan.
              <br />
              <span className="hero-headline-accent">Jaga Laut Nusantara.</span>
            </h2>

            <p className="hero-desc">
              SI-BAHARI memadukan citra radar satelit, pelacakan sinyal AIS, batas resmi maritim
              Indonesia, dan model spasial untuk mengenali aktivitas kapal gelap secara terukur.
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                className="hero-btn-primary"
                onClick={() => onNavigate("map")}
              >
                Buka Peta Pantau <ArrowRight size={15} />
              </button>
              <button
                type="button"
                className="hero-btn-ghost"
                onClick={() => onNavigate("cv")}
              >
                <span className="play-circle">
                  <Play size={10} fill="currentColor" />
                </span>
                Uji Scan Citra SAR
              </button>
            </div>
          </div>

          {/* Bottom-Right Subtle Live Insights Widget */}
          <div className="hero-insight-card">
            <div className="insight-head">
              <span className="insight-title">
                <Activity size={14} /> Live ZEE Insights
              </span>
              <button
                type="button"
                className="insight-link"
                onClick={() => onNavigate("analytics")}
              >
                Detail →
              </button>
            </div>

            <div className="insight-metric">
              <div className="insight-row">
                <span>Rasio Dark Vessel</span>
                <strong>{totals ? `${totals.overall_dark_ratio_pct}%` : "59.6%"}</strong>
              </div>
              <div className="insight-track">
                <div
                  className="insight-fill"
                  style={{ width: `${Math.min(100, totals?.overall_dark_ratio_pct ?? 59.6)}%` }}
                />
              </div>
            </div>

            <div className="insight-metric">
              <div className="insight-row">
                <span>Alert Kritis &amp; Tinggi</span>
                <strong>
                  {totals
                    ? `${totals.critical_alerts + totals.high_alerts} titik`
                    : "955 titik"}
                </strong>
              </div>
              <div className="insight-track">
                <div className="insight-fill amber" style={{ width: "68%" }} />
              </div>
            </div>

            <div className="insight-metric">
              <div className="insight-row">
                <span>Validasi CV SAR (F1)</span>
                <strong>0.817</strong>
              </div>
              <div className="insight-track">
                <div className="insight-fill green" style={{ width: "81.7%" }} />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Glass Stat Bar */}
        <div className="hero-stat-bar">
          <div className="hero-stat-item">
            <div className="stat-icon">
              <Radar size={16} />
            </div>
            <div>
              <strong>{totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "3.079"}</strong>
              <span>Titik Dark Vessel</span>
            </div>
          </div>
          <div className="hero-stat-item">
            <div className="stat-icon">
              <Globe2 size={16} />
            </div>
            <div>
              <strong>49</strong>
              <span>Segmen Batas ZEE</span>
            </div>
          </div>
          <div className="hero-stat-item">
            <div className="stat-icon">
              <ShieldAlert size={16} />
            </div>
            <div>
              <strong>439</strong>
              <span>Kawasan Konservasi MPA</span>
            </div>
          </div>
          <div className="hero-stat-item">
            <div className="stat-icon">
              <Crosshair size={16} />
            </div>
            <div>
              <strong>{summary?.model_info.dbscan_offshore_hotspots ?? 46}</strong>
              <span>Hotspot Lepas Pantai</span>
            </div>
          </div>
        </div>
      </div>

      <div className="home-container">
        {/* 4-Card Capability Strip */}
        <div>
          <div className="section-head-split">
            <div>
              <span className="section-eyebrow">KAPABILITAS SISTEM</span>
              <h3>Solusi Terpadu Pengawasan Laut</h3>
            </div>
            <p>
              Dari citra satelit hingga peta patroli, seluruh data diolah dalam satu alur yang
              mudah dibaca dan langsung bisa ditindaklanjuti.
            </p>
          </div>

          <div className="capability-grid">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="capability-card"
                  onClick={() => onNavigate(item.tab)}
                >
                  <div className={`cap-icon ${item.tone}`}>
                    <Icon size={18} />
                  </div>
                  <h4>{item.title}</h4>
                  <p>{item.desc}</p>
                  <span className="cap-arrow" aria-label={`Buka ${item.title}`}>
                    <ArrowRight size={14} />
                  </span>
                </article>
              );
            })}
          </div>
        </div>

        {/* Platform Overview Split (Zenze-style) */}
        <div className="overview-split">
          <div className="overview-copy">
            <span className="section-eyebrow">TEKNOLOGI GEOAI</span>
            <h2>
              Radar. Spasial. AI.
              <br />
              Satu Peta Terpadu.
            </h2>
            <p>
              SI-BAHARI memisahkan target kapal gelap di laut lepas dari aktivitas nelayan lokal
              pesisir. Setiap deteksi diuji terhadap batas negara, kawasan konservasi, dan klaster
              spasial untuk menentukan prioritas patroli terdekat.
            </p>

            <ul className="check-list">
              <li>
                <CheckCircle2 size={15} /> Pemantauan radar Sentinel-1 &amp; pencocokan AIS
              </li>
              <li>
                <CheckCircle2 size={15} /> 49 segmen batas luar ZEE &amp; 439 zona konservasi MPA
              </li>
              <li>
                <CheckCircle2 size={15} /> Klaster hotspot DBSCAN &amp; ETA pangkalan Bakamla
              </li>
              <li>
                <CheckCircle2 size={15} /> Scan GeoTIFF langsung untuk kapal &amp; oil spill
              </li>
            </ul>

            <div className="quick-filter-row">
              <select
                aria-label="Pilih WPP-NRI"
                value={quickWpp}
                onChange={(e) => setQuickWpp(e.target.value)}
              >
                <option value="ALL">Seluruh ZEE Indonesia</option>
                {summary?.wpp_ranking.map((w) => (
                  <option key={w.wpp_code} value={w.wpp_code}>
                    {w.wpp_code} ({w.dark_vessels})
                  </option>
                ))}
              </select>
              <select
                aria-label="Pilih Tingkat Risiko"
                value={quickRisk}
                onChange={(e) => setQuickRisk(e.target.value)}
              >
                <option value="ALL">Semua Risiko</option>
                <option value="KRITIS">Kritis (75–100)</option>
                <option value="Tinggi">Tinggi (55–74)</option>
                <option value="Sedang">Sedang (35–54)</option>
              </select>
              <button
                type="button"
                className="hero-btn-primary"
                onClick={() => onNavigate("map", quickWpp, quickRisk)}
              >
                Lihat Peta <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="overview-window">
            <div className="overview-topbar">
              <span className="overview-title">
                <span className="win-dot" /> Ringkasan Sebaran ZEE Indonesia
              </span>
              <span className="overview-meta">WGS84 · GFW &amp; Marine Regions</span>
            </div>

            <div className="overview-kpis">
              <div className="ov-kpi">
                <span>Dark Vessel</span>
                <strong>{totals ? totals.dark_vessel_points.toLocaleString("id-ID") : "3.079"}</strong>
              </div>
              <div className="ov-kpi">
                <span>Alert Kritis</span>
                <strong style={{ color: "var(--kritis)" }}>
                  {totals?.critical_alerts ?? 131}
                </strong>
              </div>
              <div className="ov-kpi">
                <span>Alert Tinggi</span>
                <strong style={{ color: "var(--tinggi)" }}>{totals?.high_alerts ?? 824}</strong>
              </div>
              <div className="ov-kpi">
                <span>CV F1-Score</span>
                <strong style={{ color: "var(--rendah)" }}>0.817</strong>
              </div>
            </div>

            <img
              src="/zee-preview.png"
              alt="Pratinjau Peta Sebaran Dark Vessel dan ZEE Indonesia SI-BAHARI"
              className="zee-preview-img"
            />
          </div>
        </div>

        {/* Priority Sectors */}
        <div>
          <div className="section-head-split">
            <div>
              <span className="section-eyebrow">FOKUS PENGAWASAN</span>
              <h3>Sektor WPP-NRI Prioritas Tertinggi</h3>
            </div>
            <button type="button" className="view-all-link" onClick={() => onNavigate("analytics")}>
              Lihat Semua WPP <ArrowRight size={14} />
            </button>
          </div>

          <div className="sector-grid">
            {topWpps.map((w) => (
              <article key={w.wpp_code} className="sector-card">
                <div className="sector-top">
                  <h4>{w.wpp_code}</h4>
                  <span className="sector-badge">{w.critical_or_high} prioritas</span>
                </div>
                <p className="sector-region">{w.region_name}</p>
                <div className="sector-metrics">
                  <div>
                    <span>Dark Vessel</span>
                    <strong>{w.dark_vessels}</strong>
                  </div>
                  <div>
                    <span>Rasio Dark</span>
                    <strong>{w.dark_ratio_pct}%</strong>
                  </div>
                  <div>
                    <span>Intrusi MPA</span>
                    <strong>{w.mpa_intrusions}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="sector-btn"
                  onClick={() => onNavigate("map", w.wpp_code, "ALL")}
                >
                  Pantau Sektor <ArrowRight size={14} />
                </button>
              </article>
            ))}
          </div>
        </div>

        <footer className="home-footer">
          <span>© 2026 SI-BAHARI · Eky Ayu Veriska — Pemantauan Dark Vessel &amp; Kedaulatan ZEE Indonesia</span>
          <span>Data: Global Fishing Watch SAR · Copernicus Sentinel-1 · Marine Regions · BIG</span>
        </footer>
      </div>
    </section>
  );
}
