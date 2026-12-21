# SI-BAHARI — Maritime Domain Awareness & Dark Vessel Monitoring Platform

Platform pemantauan maritim berbasis **Hybrid GeoAI, Analisis Spasial, dan Computer Vision SAR** untuk mendeteksi kapal tanpa sinyal AIS (*Dark Vessels*), intrusi kawasan konservasi laut, dan indikasi tumpahan minyak (*Oil Spill*) di wilayah **Zona Ekonomi Eksklusif (ZEE) Indonesia**.

- **Live Website (Frontend — Vercel):** https://si-bahari.vercel.app/
- **Live Backend API (FastAPI — Railway):** https://si-bahari-production.up.railway.app/api/health

---

## Latar Belakang Masalah & Solusi SI-BAHARI

### Masalah yang Dihadapi
1. **Kapal Gelap (*Dark Vessel*) Mematikan Transponder AIS:** Pelaku penangkapan ikan ilegal (*IUU Fishing*) dan aktivitas mencurigakan di laut sering menonaktifkan sinyal *Automatic Identification System* (AIS) agar tidak terpantau oleh sistem pelacakan kapal konvensional.
2. **Tingginya *False Alarm* di Pesisir:** Pemindaian radar satelit mentah menangkap ribuan objek di laut, termasuk perahu nelayan lokal di wilayah pesisir dan pantulan pulau kecil, sehingga menyulitkan identifikasi target ancaman lepas pantai yang sesungguhnya.
3. **Keterbatasan Armada Patroli di Wilayah Laut yang Luas:** Wilayah ZEE Indonesia dan 11 Wilayah Pengelolaan Perikanan (WPP-NRI 571–718) sangat luas, sehingga dibutuhkan sistem penilaian risiko otomatis dan estimasi jarak patroli terdekat agar respons lebih tepat sasaran.

### Solusi yang Dihadirkan SI-BAHARI
1. **Fusi Radar Satelit Sentinel-1 SAR + Data AIS:** Mengidentifikasi kapal yang tetap tertangkap radar satelit meskipun mematikan AIS (*unmatched / dark vessel*), menghasilkan **3.079** titik *dark vessel* dengan rasio **59,6%** tanpa AIS pada periode pengamatan (`2026-12-01` s.d. `2026-12-05`).
2. **Hybrid GeoAI Scoring (`0–100`) & Filter Pesisir (`≤ 12 NM`):** Menggabungkan aturan kebijakan maritim (`70%`) dengan *Unsupervised ML* `Isolation Forest` (`30%`) dan klaster spasial `DBSCAN` (**46** hotspot lepas pantai), serta menurunkan bobot **1.208** titik pesisir (`≤ 12 NM`) untuk menekan *false alarm* nelayan lokal.
3. **Evaluasi Spasial ZEE, MPA, & ALKI + Dispatch Patroli:** Menguji posisi setiap kapal terhadap **49** segmen batas maritim terluar, **439** kawasan konservasi laut (MPA), dan **42** segmen koridor resmi ALKI, lalu menghitung jarak geodesik `WGS84` dan estimasi waktu tiba (*ETA*) dari **8** pangkalan patroli Bakamla/PSDKP terdekat.
4. **Lab Computer Vision Citra SAR:** Memindai potongan citra Sentinel-1 GeoTIFF secara langsung menggunakan detektor adaptif skala desibel (*CFAR-inspired*) + *Vector Land Mask* (Natural Earth 1:10m + buffer 250 m) untuk menemukan kandidat kapal dan anomali *oil spill*, dengan validasi silang terhadap referensi *Deep Learning* Global Fishing Watch (**F1-Score `0.817` & `0.798`**).

---

## Tampilan Dashboard

### 1. Beranda & Ringkasan Indikator ZEE
![Beranda SI-BAHARI](docs/screenshots/beranda.png)

### 2. Peta Pantau Interaktif & Antrean Peringatan Prioritas
![Peta Pantau SI-BAHARI](docs/screenshots/peta-pantau.png)

### 3. Analitik Kerawanan per WPP-NRI & Tren Bendera Events
![Analitik WPP SI-BAHARI](docs/screenshots/analitik-wpp.png)

### 4. Lab Computer Vision — Scan Citra Sentinel-1 GeoTIFF
![Scan Citra SAR SI-BAHARI](docs/screenshots/scan-sar.png)

---

## Arsitektur & Tech Stack
- **Frontend (`frontend/` — Deployed on Vercel):** **Vite + React + TypeScript**, `Leaflet.js`, `Chart.js`, dan `Lucide Icons`. Terhubung ke API backend melalui variabel `VITE_API_BASE_URL` (atau `/api/...` otomatis saat dijalankan dalam satu server).
- **Backend & GeoAI Engine (`app/` — Deployed on Railway):** **Python 3.12 + FastAPI**, `GeoPandas`, `Shapely`, `PyProj`, `scikit-learn` (`DBSCAN`, `IsolationForest`), `Rasterio`, dan `OpenCV`.
- **Sumber Data:** Global Fishing Watch (GFW SAR & Events API), Copernicus Data Space Ecosystem (Sentinel-1 GRD GeoTIFF), Marine Regions (World EEZ v12), Protected Planet / UNEP-WCMC (MPA), dan Badan Informasi Geospasial / BIG (WPP-NRI & ALKI).

---

## Cara Menjalankan Secara Lokal

1. **Salin & isi konfigurasi environment (opsional, hanya untuk menarik data API baru via `scripts/`):**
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
   cd frontend
   npm install
   npm run build
   cd ..
   ```

4. **Jalankan server terpadu (FastAPI + Frontend Build):**
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
   Buka `http://127.0.0.1:8000` di browser. *(Di Windows, bisa langsung klik 2x file `run.bat`.)*

---

## Arsitektur Deployment Produksi
- **Backend (Railway via `Dockerfile`):** Multi-stage build berbasis `node:22-bookworm-slim` dan `python:3.12-slim-bookworm` (`libexpat1`, `libgl1`, `libgomp1`, `libglib2.0-0`), mendukung konfigurasi `PORT` dinamis dan `ALLOWED_ORIGINS` CORS.
- **Frontend (Vercel):** Root directory `frontend/` (Vite build) dengan environment variable `VITE_API_BASE_URL` diarahkan ke domain Railway (`https://si-bahari-production.up.railway.app`).

---

## Hak Cipta & Lisensi
**Copyright © 2026 Eky Ayu Veriska ([@Ayuve](https://github.com/Ayuve)). All Rights Reserved.**

Seluruh kode sumber dan desain platform **SI-BAHARI** dilindungi hak cipta (lihat berkas [LICENSE](LICENSE)). Diizinkan untuk peninjauan portofolio atau evaluasi akademik/kompetisi, namun dilarang menyalin, mendistribusikan ulang, atau memakai ulang untuk kepentingan komersial tanpa izin tertulis pemilik hak cipta. Data maritim eksternal mengikuti ketentuan lisensi masing-masing penyedia (Global Fishing Watch, Copernicus Sentinel-1, Marine Regions, dan BIG).
