import { useState } from "react";
import {
  Activity,
  Anchor,
  ArrowRight,
  ArrowUpRight,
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

  const totalPoints = totals?.dark_vessel_points || 3079;
  const riskTiers = [
    {
      label: "Kritis",
      range: "75–100",
      count: totals?.critical_alerts ?? 131,
      color: "var(--kritis)",
      filter: "KRITIS",
    },
    {
      label: "Tinggi",
      range: "55–74",
      count: totals?.high_alerts ?? 824,
      color: "var(--tinggi)",
      filter: "Tinggi",
    },
    {
      label: "Sedang",
      range: "35–54",
      count: totals?.medium_alerts ?? 986,
      color: "var(--sedang)",
      filter: "Sedang",
    },
    {
      label: "Rendah",
      range: "0–34",
      count: totals?.low_alerts ?? 1138,
      color: "var(--rendah)",
      filter: "Rendah",
    },
  ].map((tier) => ({
    ...tier,
    pct: ((tier.count / Math.max(1, totalPoints)) * 100).toFixed(1),
  }));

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

          {/* Subtle Live Insights Card */}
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
        {/* Editorial Statement Row */}
        <div className="editorial-intro">
          <div className="editorial-intro-head">
            <span className="section-eyebrow">Tentang SI-BAHARI</span>
            <h3>Pemantauan Kedaulatan Laut Berbasis Satelit</h3>
          </div>
          <p className="intro-statement">
            SI-BAHARI adalah platform pemantauan maritim untuk mendeteksi kapal yang mematikan
            transponder AIS di Zona Ekonomi Eksklusif Indonesia. Platform ini memadukan citra radar
            satelit Sentinel-1, data AIS, dan batas resmi wilayah laut, lalu memberi skor risiko
            pada setiap deteksi agar patroli dapat difokuskan pada wilayah yang paling rawan.
          </p>
        </div>

        {/* 3 Asymmetric Bento Cards (Horizon Courts + Lumior inspired) */}
        <div className="bento-trio">
          {/* Card 1: Dark Statement Card */}
          <article className="bento-card bento-dark" onClick={() => onNavigate("map")}>
            <div className="bento-top-icon">
              <Radar size={20} />
            </div>
            <p className="bento-lead">
              Deteksi radar <strong>Sentinel-1</strong> menembus malam dan awan —{" "}
              <span>
                memetakan posisi kapal tanpa AIS terhadap 49 batas luar ZEE dan jalur resmi ALKI.
              </span>
            </p>
            <div className="bento-switch-row">
              <span className="switch-pill" aria-hidden="true">
                <span className="switch-knob" />
              </span>
              <span>Filter Pesisir &gt; 12 NM</span>
            </div>
          </article>

          {/* Card 2: Visual Map Card with Center Glass Pill */}
          <article className="bento-card bento-visual" onClick={() => onNavigate("map")}>
            <img
              src="/zee-preview.png"
              alt="Peta sebaran ZEE dan dark vessel Indonesia"
              className="bento-bg-img"
            />
            <div className="bento-visual-scrim" />
            <span className="bento-center-pill">Peta ZEE &amp; 439 Zona MPA</span>
            <span className="bento-corner-arrow" aria-hidden="true">
              <ArrowUpRight size={15} />
            </span>
          </article>

          {/* Card 3: Dark Informative Risk Classification Breakdown */}
          <article className="bento-card bento-risk">
            <div className="risk-card-head">
              <div>
                <div className="bento-big-num">{totalPoints.toLocaleString("id-ID")}</div>
                <div className="bento-risk-sub">Klasifikasi Risiko Dark Vessel</div>
              </div>
              <span className="risk-scope-badge">Skor 0–100</span>
            </div>

            <div
              className="risk-stacked-bar"
              role="img"
              aria-label="Proporsi tingkat risiko Kritis, Tinggi, Sedang, dan Rendah"
            >
              {riskTiers.map((tier) => (
                <div
                  key={tier.label}
                  style={{ width: `${tier.pct}%`, background: tier.color }}
                  title={`${tier.label}: ${tier.count} titik (${tier.pct}%)`}
                />
              ))}
            </div>

            <div className="risk-tier-list">
              {riskTiers.map((tier) => (
                <button
                  key={tier.label}
                  type="button"
                  className="risk-tier-row"
                  onClick={() => onNavigate("map", "ALL", tier.filter)}
                >
                  <span className="risk-tier-name">
                    <span className="risk-dot" style={{ background: tier.color }} />
                    <span>{tier.label}</span>
                    <span className="risk-range">({tier.range})</span>
                  </span>
                  <span className="risk-tier-val">
                    <strong>{tier.count.toLocaleString("id-ID")}</strong>
                    <span className="risk-pct">{tier.pct}%</span>
                  </span>
                </button>
              ))}
            </div>
          </article>
        </div>

        {/* Clean Open Numbers Row (Horizon style) */}
        <div className="numbers-strip">
          <div className="numbers-caption">Sekilas indikator pengawasan pada periode aktif</div>
          <div className="numbers-grid">
            <div className="number-col">
              <strong>{totals ? `${totals.overall_dark_ratio_pct}%` : "59.6%"}</strong>
              <span>Rasio Tanpa AIS</span>
            </div>
            <div className="number-col">
              <strong>439</strong>
              <span>Kawasan Konservasi MPA</span>
            </div>
            <div className="number-col">
              <strong>42</strong>
              <span>Segmen Koridor ALKI</span>
            </div>
            <div className="number-col">
              <strong>0.817</strong>
              <span>F1-Score Deteksi SAR</span>
            </div>
          </div>
        </div>

        {/* Asymmetric Services / Modules Row (Horizon bottom Services style) */}
        <div className="modules-trio">
          <div className="modules-intro">
            <span className="pill-tag">Modul Sistem</span>
            <h3>Dari citra radar mentah hingga estimasi rute patroli.</h3>
            <p>
              Jelajahi analitik wilayah perairan WPP-NRI, pindai potongan citra GeoTIFF, atau filter
              langsung zona rawan di peta interaktif.
            </p>
            <button
              type="button"
              className="pill-cta-btn"
              onClick={() => onNavigate("analytics")}
            >
              Buka Analitik WPP <ArrowUpRight size={14} />
            </button>
          </div>

          <article className="module-photo-card" onClick={() => onNavigate("cv")}>
            <img
              src="/hero-maritime.jpg"
              alt="Scan citra radar satelit Sentinel-1 SAR"
              className="bento-bg-img"
            />
            <div className="module-photo-scrim" />
            <span className="module-top-pill">Lab Scan Citra SAR</span>
            <div className="module-photo-bottom">
              <p>Deteksi kandidat kapal &amp; anomali tumpahan minyak langsung dari GeoTIFF.</p>
              <span className="module-circle-btn" aria-hidden="true">
                <ArrowUpRight size={15} />
              </span>
            </div>
          </article>

          <div className="module-filter-card">
            <div className="module-thumb-wrap">
              <img
                src="/zee-preview.png"
                alt="Pratinjau Peta Sebaran ZEE"
                className="module-thumb-img"
              />
              <span className="module-top-pill dark">Peta Interaktif</span>
            </div>
            <div className="module-filter-body">
              <p>Pilih wilayah WPP-NRI dan tingkat risiko untuk langsung memantau titik di peta.</p>
              <div className="module-selects">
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
              </div>
              <button
                type="button"
                className="module-go-btn"
                onClick={() => onNavigate("map", quickWpp, quickRisk)}
              >
                Tampilkan di Peta <ArrowRight size={14} />
              </button>
            </div>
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
          <span>
            © 2026 SI-BAHARI · Eky Ayu Veriska — Pemantauan Dark Vessel &amp; Kedaulatan ZEE
            Indonesia
          </span>
          <span>Data: Global Fishing Watch SAR · Copernicus Sentinel-1 · Marine Regions · BIG</span>
        </footer>
      </div>
    </section>
  );
}
