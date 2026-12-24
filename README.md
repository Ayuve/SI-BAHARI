# SI-BAHARI — Maritime Domain Awareness & Dark Vessel Monitoring Platform

**Bilingual Documentation:** [English](#english) · [Bahasa Indonesia](#bahasa-indonesia)

A **Hybrid GeoAI, Spatial Analytics, and SAR Computer Vision** maritime intelligence platform for detecting AIS-dark vessels (*Dark Vessels*), Marine Protected Area (MPA) intrusions, and potential oil spill anomalies across **Indonesia's Exclusive Economic Zone (EEZ)**.

- **Live Website (Frontend — Vercel):** https://si-bahari.vercel.app/
- **Live Backend API (FastAPI — Railway):** https://si-bahari-production.up.railway.app/api/health

---

<a id="english"></a>
## English

### Problem Statement & Solution

#### Maritime Challenges Addressed
1. **AIS-Dark Vessels Turning Off Transponders:** Illegal fishing (*IUU Fishing*) and suspicious vessels routinely disable their *Automatic Identification System* (AIS) to evade conventional maritime tracking.
2. **High Coastal Radar False Alarms:** Raw satellite radar scans pick up thousands of near-shore small fishing boats and island clutter, obscuring genuine offshore threats.
3. **Limited Patrol Fleet vs. Vast Maritime Jurisdiction:** Indonesia's EEZ and 11 Fisheries Management Areas (WPP-NRI 571–718) span millions of square kilometers, requiring automated risk prioritization and nearest-base patrol routing.

#### How SI-BAHARI Solves Them
1. **Sentinel-1 SAR + AIS Fusion (Rolling 5-Day Window):** Identifies vessels visible on radar despite having no matching AIS broadcast (*unmatched / dark vessels*). Using the automated rolling 5-day pipeline (e.g., `2026-12-17` to `2026-12-21`), the platform tracked **2,778** dark vessel points (**2,859** SAR detections) with a **70.2%** dark ratio, alongside **200** recent encounter/loitering events.
2. **Hybrid GeoAI Risk Scoring (`0–100`), Priority Filtering & Coastal Guard (`≤ 12 NM`):** Combines maritime domain rules (**70%**) with unsupervised ML `Isolation Forest` (**30%**) and offshore `DBSCAN` clustering (**43** offshore hotspots in the latest window), while down-weighting **1,289** near-shore points (`≤ 12 NM`) to reduce local small-boat false positives. By default, the command map prioritizes **`KRITIS & Tinggi`** targets (**895** high-risk points in the latest run), with instant toggling for all **2,778** detections via the unified `Kontrol & Filter` panel.
3. **Spatial Compliance & Patrol Dispatch:** Evaluates every target against **49** outer maritime boundary segments, **439** MPAs, and **42** official ALKI sea-lane segments, then computes geodesic `WGS84` distances and patrol *ETA* (`22 knots`) from **8** Bakamla/PSDKP patrol bases.
4. **SAR Computer Vision Lab:** Scans uploaded Sentinel-1 GeoTIFF imagery in real time using an adaptive decibel-scale detector (*CFAR-inspired*) + *Vector Land Mask* (Natural Earth 1:10m + 250 m coastal buffer) to detect ship candidates and oil spill anomalies, cross-validated against Global Fishing Watch Deep Learning detections (**F1-Score `0.817` & `0.798`**).

### Near-Realtime Daily Auto-Sync
Rather than serving static snapshots, SI-BAHARI refreshes Indonesia's EEZ dataset automatically every day via **GitHub Actions** ([daily-gfw-sync.yml](.github/workflows/daily-gfw-sync.yml), running daily at `19:00 UTC` / `02:00 WIB`) and [sync_gfw_latest.py](scripts/sync_gfw_latest.py):
- **Dynamic Window Discovery:** Probes Global Fishing Watch (`public-global-sar-presence:latest`) to locate the newest indexed SAR date (typically accounting for **~3 days** of satellite processing latency) and pulls the latest **5-day SAR** + **35-day Events** window.
- **Automated Re-Scoring:** Re-runs `build_spatial_analytics()` to recompute coastal/EEZ/MPA/ALKI geometry joins, `DBSCAN` hotspots, and `Isolation Forest` anomaly scores, then commits refreshed artifacts to trigger backend redeployment.
- **Natural Daily Variation:** Total detections naturally fluctuate (typically ~2,000–4,000 points per 5-day window) as Sentinel-1 orbital swaths sweep different corridors of the Indonesian archipelago each day.

### Tech Stack & Deployment
- **Frontend (`frontend/` — Vercel):** **Vite + React + TypeScript**, `Leaflet.js`, `Chart.js`, `Lucide Icons` connected via `VITE_API_BASE_URL`.
- **Backend & GeoAI Engine (`app/` — Railway via `Dockerfile`):** **Python 3.12 + FastAPI**, `GeoPandas`, `Shapely`, `PyProj`, `scikit-learn` (`DBSCAN`, `IsolationForest`), `Rasterio`, `OpenCV`.
- **Data Sources:** Global Fishing Watch (SAR & Events API v3), Copernicus Data Space Ecosystem (Sentinel-1 GRD GeoTIFF), Marine Regions (World EEZ v12), Protected Planet / UNEP-WCMC (MPA), and Badan Informasi Geospasial / BIG (WPP-NRI & ALKI).

---

## Dashboard Preview / Tampilan Dashboard

### 1. Overview & Live EEZ Indicators (*Beranda*)
![Beranda SI-BAHARI](docs/screenshots/beranda.png)

### 2. Interactive Command Map & Priority Queue (*Peta Pantau*)
![Peta Pantau SI-BAHARI](docs/screenshots/peta-pantau.png)

### 3. WPP-NRI Risk Analytics & Flag Breakdown (*Analitik WPP*)
![Analitik WPP SI-BAHARI](docs/screenshots/analitik-wpp.png)

### 4. Sentinel-1 GeoTIFF Computer Vision Lab (*Scan SAR*)
![Scan Citra SAR SI-BAHARI](docs/screenshots/scan-sar.png)

---

<a id="bahasa-indonesia"></a>
## Bahasa Indonesia

### Latar Belakang Masalah & Solusi SI-BAHARI

#### Masalah yang Dihadapi
1. **Kapal Gelap (*Dark Vessel*) Mematikan Transponder AIS:** Pelaku penangkapan ikan ilegal (*IUU Fishing*) dan aktivitas mencurigakan di laut sering menonaktifkan sinyal *Automatic Identification System* (AIS) agar lolos dari pemantauan konvensional.
2. **Tingginya *False Alarm* di Pesisir:** Pemindaian radar satelit mentah menangkap ribuan perahu nelayan lokal dan pantulan garis pantai, sehingga target ancaman lepas pantai sulit dipisahkan.
3. **Keterbatasan Armada Patroli di Wilayah Luas:** ZEE Indonesia dan 11 Wilayah Pengelolaan Perikanan (WPP-NRI 571–718) sangat luas, sehingga dibutuhkan prioritas risiko otomatis dan estimasi jarak patroli terdekat.

#### Solusi yang Dihadirkan SI-BAHARI
1. **Fusi Radar Satelit Sentinel-1 SAR + Data AIS (*Rolling 5-Day Window*):** Mengidentifikasi kapal yang tetap tertangkap radar meskipun mematikan AIS (*unmatched / dark vessel*). Melalui pipeline otomatis 5 hari terbaru (contoh periode `2026-12-17` s.d. `2026-12-21`), tercatat **2.778** titik *dark vessel* (**2.859** deteksi SAR) dengan rasio **70,2%** tanpa AIS, dilengkapi **200** event *loitering/encounters*.
2. **Hybrid GeoAI Scoring (`0–100`), Filter Prioritas, & Reduksi Pesisir (`≤ 12 NM`):** Menggabungkan aturan kebijakan maritim (**70%**) dengan *Unsupervised ML* `Isolation Forest` (**30%**) dan klaster spasial `DBSCAN` (**43** hotspot lepas pantai pada periode terbaru), serta menandai **1.289** titik pesisir (`≤ 12 NM`) untuk menekan *false alarm* nelayan lokal. Secara default, `Peta Pantau` menyorot target **`KRITIS & Tinggi`** (**895** titik pada periode terbaru) agar fokus pada ancaman prioritas, dengan opsi menampilkan seluruh titik lewat panel `Kontrol & Filter`.
3. **Evaluasi Spasial ZEE, MPA, & ALKI + Dispatch Patroli:** Menguji posisi kapal terhadap **49** segmen batas maritim terluar, **439** kawasan konservasi laut (MPA), dan **42** segmen koridor ALKI, lalu menghitung jarak geodesik `WGS84` dan estimasi tiba (*ETA* `22 knot`) dari **8** pangkalan patroli Bakamla/PSDKP.
4. **Lab Computer Vision Citra SAR:** Memindai potongan citra Sentinel-1 GeoTIFF secara *real-time* memakai detektor adaptif berbasis desibel (*CFAR-inspired*) + *Vector Land Mask* (Natural Earth 1:10m + buffer 250 m) untuk menemukan kandidat kapal dan anomali *oil spill*, dengan validasi silang terhadap referensi *Deep Learning* GFW (**F1-Score `0.817` & `0.798`**).

### Sinkronisasi Data Otomatis (*Near-Realtime Pipeline*)
SI-BAHARI memperbarui data ZEE Indonesia secara otomatis setiap hari melalui **GitHub Actions** ([daily-gfw-sync.yml](.github/workflows/daily-gfw-sync.yml) pukul `02.00 WIB` / `19:00 UTC`) dan skrip [sync_gfw_latest.py](scripts/sync_gfw_latest.py):
- **Deteksi Jendela Terbaru:** Mengecek tanggal akuisisi SAR terbaru yang tersedia di GFW API (umumnya ada jeda pemrosesan satelit **±3 hari**), lalu menarik **5 hari SAR** dan **35 hari Events** terkini.
- **Re-Scoring Otomatis:** Menjalankan ulang `build_spatial_analytics()` untuk menghitung ulang seluruh metrik spasial, `DBSCAN`, dan `Isolation Forest` secara otomatis.
- **Variasi Harian Wajar:** Total titik berubah dinamis (~2.000–4.000 titik per 5 hari) mengikuti pergeseran lintasan orbit (*swath*) satelit Sentinel-1 dan aktivitas pelayaran di Indonesia.

---

## Local Setup / Cara Menjalankan Secara Lokal

1. **Configure Environment (optional, required only for fetching fresh API data via `scripts/`):**
   ```powershell
   copy .env.example .env
   ```
   Fill `GFW_API_TOKEN`, `CDSE_CLIENT_ID`, and `CDSE_CLIENT_SECRET` in `.env`.

2. **Install Python Dependencies:**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. **Build React + TypeScript Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run build
   cd ..
   ```

4. **Run Unified Server (FastAPI + Frontend Build) & Optional Manual Sync:**
   ```powershell
   .\.venv\Scripts\python.exe scripts/sync_gfw_latest.py
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
   Open `http://127.0.0.1:8000` in your browser *(or double-click `run.bat` on Windows)*.

---

## Production Architecture / Arsitektur Deployment
- **Backend (Railway via `Dockerfile`):** Multi-stage build using `node:22-bookworm-slim` and `python:3.12-slim-bookworm` (`libexpat1`, `libgl1`, `libgomp1`, `libglib2.0-0`), supporting dynamic `PORT` and `ALLOWED_ORIGINS` CORS.
- **Frontend (Vercel):** Root directory `frontend/` (Vite build) connected via `VITE_API_BASE_URL` to `https://si-bahari-production.up.railway.app`.

---

## Copyright & License / Hak Cipta & Lisensi
**Copyright © 2026 Eky Ayu Veriska ([@Ayuve](https://github.com/Ayuve)). All Rights Reserved.**

All source code and platform design for **SI-BAHARI** are protected by copyright (see [LICENSE](LICENSE)). Viewing for portfolio, academic, or competition evaluation is permitted; copying, redistribution, or commercial reuse without prior written permission is prohibited. External maritime datasets remain subject to their respective provider licenses (Global Fishing Watch, Copernicus Sentinel-1, Marine Regions, and BIG).
