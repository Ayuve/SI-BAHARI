@echo off
cd /d "%~dp0"
echo Menyalakan server SI-BAHARI di http://127.0.0.1:8000 ...
start "" http://127.0.0.1:8000
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
pause
