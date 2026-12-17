import type { TabKey } from "../types/maritime";

interface HeaderNavProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  period: string;
}

export function HeaderNav({ activeTab, onSelectTab }: HeaderNavProps) {
  return (
    <header className="topbar">
      <div
        className="brand"
        style={{ cursor: "pointer" }}
        onClick={() => onSelectTab("home")}
        title="Beranda SI-BAHARI"
      >
        <div className="brand-badge">SB</div>
        <h1>SI-BAHARI</h1>
      </div>

      <nav className="nav-links">
        <button
          className={`nav-link ${activeTab === "home" ? "active" : ""}`}
          onClick={() => onSelectTab("home")}
        >
          Beranda
        </button>
        <button
          className={`nav-link ${activeTab === "map" ? "active" : ""}`}
          onClick={() => onSelectTab("map")}
        >
          Peta Pantau
        </button>
        <button
          className={`nav-link ${activeTab === "analytics" ? "active" : ""}`}
          onClick={() => onSelectTab("analytics")}
        >
          Analitik WPP
        </button>
        <button
          className={`nav-link ${activeTab === "cv" ? "active" : ""}`}
          onClick={() => onSelectTab("cv")}
        >
          Scan SAR
        </button>
      </nav>

      <button className="nav-cta" onClick={() => onSelectTab("map")}>
        Buka Command Map
      </button>
    </header>
  );
}
