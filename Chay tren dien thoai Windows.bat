@echo off
REM Bam dup file nay tren Windows de mo Stock Lab tren DIEN THOAI (cung mang Wi-Fi).
REM Cua so se in dia chi http://192.168.x.x:8000/mobile.html - mo dia chi do tren dien thoai.
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py --lan
) else (
  echo Khong tim thay Python - cai Python 3 tu python.org roi chay lai.
)
pause
