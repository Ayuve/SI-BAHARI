import { BarChart3, Map, ScanSearch } from "lucide-react";
import type { TabKey } from "../types/maritime";

interface HeaderNavProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  period: string;
}

export function HeaderNav({ activeTab, onSelectTab, period }: HeaderNavProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-badge">SB</div>
        <div>
          <h1>SI-BAHARI</h1>
          <span>Maritime Domain Awareness • Hybrid GeoAI &amp; SAR CV</span>
        </div>
      </div>

      <nav className="tabs">
        <button
          className={`tab-btn ${activeTab === "map" ? "active" : ""}`}
          onClick={() => onSelectTab("map")}
        >
          <Map size={15} />
          Command Map &amp; Alerts
        </button>
        <button
          className={`tab-btn ${activeTab === "analytics" ? "active" : ""}`}
          onClick={() => onSelectTab("analytics")}
        >
          <BarChart3 size={15} />
          Analitik WPP &amp; Model
        </button>
        <button
          className={`tab-btn ${activeTab === "cv" ? "active" : ""}`}
          onClick={() => onSelectTab("cv")}
        >
          <ScanSearch size={15} />
          Scan Citra SAR (CV)
        </button>
      </nav>

      <div className="period-pill">{period || "Memuat data..."}</div>
    </header>
  );
}
