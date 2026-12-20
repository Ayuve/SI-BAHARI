---
title: SI-BAHARI
sdk: docker
app_port: 7860
---


---
title: SI-BAHARI
emoji: 🛰️
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# SI-BAHARI — Maritime Domain Awareness & Dark Vessel Monitoring Platform

Platform pemantauan maritim berbasis **Hybrid GeoAI, Analisis Spasial, dan Computer Vision SAR** untuk mendeteksi kapal tanpa sinyal AIS (*Dark Vessels*), intrusi kawasan konservasi laut, dan indikasi tumpahan minyak (*Oil Spill*) di wilayah **ZEE Indonesia**.

## Arsitektur & Tech Stack
- **Backend:** Python 3.13 + **FastAPI** + `GeoPandas`, `Shapely`, `PyProj`, `scikit-learn` (`DBSCAN`, `IsolationForest`), `Rasterio`, `OpenCV`.
- **Frontend:** **Vite + React + TypeScript** + `Leaflet.js` + `Chart.js` + `Lucide Icons`. Hasil build (`frontend/dist`) disajikan langsung oleh FastAPI sehingga cukup menjalankan satu server lokal.

## Fitur Utama & Metodologi Model
1. **Command Map & Priority Alert Queue (`Leaflet.js`):**
   - Multi-layer spasial: ZEE Indonesia, 49 segmen Batas Maritim Terluar, 11 WPP-NRI, 439 Kawasan Konservasi Laut (MPA), 42 segmen ALKI, 8 Pangkalan Patroli Bakamla/PSDKP, Events (*Loitering* & *Encounters*), serta titik *Dark Vessel*.
   - Filter operasional termasuk **Sembunyikan Pesisir (`≤ 12 NM`)**, **Hanya Kawasan MPA**, dan **Hanya Hotspot DBSCAN**.
2. **Hybrid GeoAI Risk & Anomaly Scoring (`0–100`):**
   - Menggabungkan **Rule-Based Maritime Policy Scoring (70%)** (jarak garis pantai dari 6.150+ kontur pulau, batas ZEE, MPA, koridor ALKI `25 NM` PP 37/2002) dengan **Unsupervised ML `Isolation Forest` (30%)** atas 7 fitur spasial-perilaku dan **Spatial Hotspot Clustering `DBSCAN`** lepas pantai (`eps = 10 NM`).
3. **Patrol Dispatch Estimator & Workflow:**
   - Menghitung jarak geodesik `WGS84` (`NM`) dan estimasi waktu tempuh (`ETA`, asumsi 22 knot) dari 3 pangkalan terdekat serta pengelolaan status investigasi alert.
4. **Lab Computer Vision Citra SAR (`Rasterio` + `OpenCV`):**
   - Detektor adaptif skala desibel (*CFAR-inspired*) + **Vector Land Masking** (Natural Earth 1:10m + buffer 250 m) untuk kandidat kapal & anomali *oil spill*.
   - Tervalidasi silang pada 2 lintasan Sentinel-1 (`2026-11-27` & `2026-12-08`) melawan referensi Deep Learning GFW (**F1-Score `0.817` & `0.798`**).

## Cara Menjalankan Secara Lokal

1. **Salin & isi konfigurasi environment:**
   ```powershell
   copy .env.example .env
   ```
   Isi `GFW_API_TOKEN`, `CDSE_CLIENT_ID`, dan `CDSE_CLIENT_SECRET` di `.env`.

2. **Install dependensi Python:**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. **Build Frontend React + TypeScript:**
   ```powershell
   npm --prefix frontend install
   npm --prefix frontend run build
   ```

4. **Jalankan server terpadu (FastAPI + Frontend Build):**
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
   Buka `http://127.0.0.1:8000` di browser. *(Untuk mode pengembangan frontend terpisah dengan hot-reload, jalankan juga `npm --prefix frontend run dev` pada port `5173`.)*

## Cara Menjalankan Cepat (Windows)
Klik 2x file `run.bat` di folder project untuk langsung menyalakan server lokal dan membuka `http://127.0.0.1:8000`.

## Cara Deploy (Docker — Cloud Run / Render / HF Spaces)
Proyek ini sudah dilengkapi `Dockerfile` multi-stage (otomatis build `frontend/dist` dan menjalankan FastAPI pada `$PORT`).

### Opsi A — Google Cloud Run (`gcloud`)
```bash
gcloud run deploy si-bahari --source . --region asia-southeast2 --memory 2Gi --allow-unauthenticated
```

### Opsi B — Render (GitHub Auto-Deploy)
1. Buat **New Web Service** di Render → hubungkan ke repo `Ayuve/SI-BAHARI`.
2. Pilih **Language / Runtime: Docker**.
3. Tambahkan Environment Variables (opsional, hanya jika ingin tarik data API baru): `GFW_API_TOKEN`, `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`.

### Opsi C — Hugging Face Spaces (Docker, Gratis 16 GB RAM)
Buat Space baru bertipe **Docker** (blank) dan set port `7860` (`PORT=7860` di Variables).

## Hak Cipta & Lisensi
**Copyright © 2026 Eky Ayu Veriska ([@Ayuve](https://github.com/Ayuve)). All Rights Reserved.**

Seluruh kode sumber dan desain platform **SI-BAHARI** dilindungi hak cipta (lihat berkas [LICENSE](LICENSE)). Diizinkan untuk peninjauan portofolio atau evaluasi akademik/kompetisi, namun dilarang menyalin, mendistribusikan ulang, atau memakai ulang untuk kepentingan komersial tanpa izin tertulis pemilik hak cipta. Data maritim eksternal mengikuti ketentuan lisensi masing-masing penyedia (Global Fishing Watch, Copernicus Sentinel-1, Marine Regions, dan BIG).
