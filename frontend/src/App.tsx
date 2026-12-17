import { useEffect, useState } from "react";
import { fetchSummary } from "./api/client";
import { AnalyticsView } from "./components/AnalyticsView";
import { CommandMapView } from "./components/CommandMapView";
import { CvLabView } from "./components/CvLabView";
import { HeaderNav } from "./components/HeaderNav";
import { HomeView } from "./components/HomeView";
import type { SummaryResponse, TabKey } from "./types/maritime";

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [requestedWpp, setRequestedWpp] = useState<string | undefined>(undefined);
  const [requestedRisk, setRequestedRisk] = useState<string | undefined>(undefined);

  useEffect(() => {
    void fetchSummary().then(setSummary);
  }, []);

  const handleNavigate = (tab: TabKey, wppFilter?: string, riskFilter?: string) => {
    if (wppFilter) {
      setRequestedWpp(wppFilter);
    }
    if (riskFilter) {
      setRequestedRisk(riskFilter);
    }
    setActiveTab(tab);
  };

  return (
    <div className="app-shell">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        period={summary?.period ?? ""}
      />
      <main className="main-area">
        <HomeView
          summary={summary}
          visible={activeTab === "home"}
          onNavigate={handleNavigate}
        />
        <CommandMapView
          summary={summary}
          visible={activeTab === "map"}
          requestedWpp={requestedWpp}
          requestedRisk={requestedRisk}
        />
        <AnalyticsView summary={summary} visible={activeTab === "analytics"} />
        <CvLabView visible={activeTab === "cv"} />
      </main>
    </div>
  );
}

export default App;
