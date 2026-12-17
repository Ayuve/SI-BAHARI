import { useEffect, useState } from "react";
import { fetchSummary } from "./api/client";
import { AnalyticsView } from "./components/AnalyticsView";
import { CommandMapView } from "./components/CommandMapView";
import { CvLabView } from "./components/CvLabView";
import { HeaderNav } from "./components/HeaderNav";
import type { SummaryResponse, TabKey } from "./types/maritime";

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("map");
  const [summary, setSummary] = useState<SummaryResponse | null>(null);

  useEffect(() => {
    void fetchSummary().then(setSummary);
  }, []);

  return (
    <div className="app-shell">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        period={summary?.period ?? ""}
      />
      <main className="main-area">
        <CommandMapView summary={summary} visible={activeTab === "map"} />
        <AnalyticsView summary={summary} visible={activeTab === "analytics"} />
        <CvLabView visible={activeTab === "cv"} />
      </main>
    </div>
  );
}

export default App;
