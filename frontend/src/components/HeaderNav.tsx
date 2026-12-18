import { ArrowRight, Compass } from "lucide-react";
import type { TabKey } from "../types/maritime";

interface HeaderNavProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  period: string;
}

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: "home", label: "Beranda" },
  { key: "map", label: "Peta Pantau" },
  { key: "analytics", label: "Analitik WPP" },
  { key: "cv", label: "Scan SAR" },
];

export function HeaderNav({ activeTab, onSelectTab }: HeaderNavProps) {
  return (
    <header className="topbar">
      <button
        type="button"
        className="brand"
        onClick={() => onSelectTab("home")}
        title="Beranda SI-BAHARI"
      >
        <span className="brand-emblem" aria-hidden="true">
          <Compass size={17} />
        </span>
        <span className="brand-text">
          <span className="brand-wordmark">SI-BAHARI</span>
          <span className="brand-sub">Maritime Intelligence</span>
        </span>
      </button>

      <nav className="nav-links" aria-label="Navigasi Utama">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`nav-link ${activeTab === item.key ? "active" : ""}`}
            onClick={() => onSelectTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <button type="button" className="nav-cta" onClick={() => onSelectTab("map")}>
        Buka Peta <ArrowRight size={14} />
      </button>
    </header>
  );
}
