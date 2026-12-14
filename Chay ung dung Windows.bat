@echo off
REM Bấm đúp file này trên Windows để chạy Stock Lab qua máy chủ cục bộ.
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py
) else (
  echo Khong tim thay Python - mo thang index.html bang trinh duyet.
  start "" index.html
)
pause
