#!/bin/bash
# Bấm đúp file này trên macOS để chạy Stock Lab qua máy chủ cục bộ.
# Lần đầu: nếu macOS chặn ("unidentified developer"): Cài đặt hệ thống > Quyền riêng tư & Bảo mật > "Vẫn mở" (Open Anyway),
# hoặc trong Terminal: xattr -dr com.apple.quarantine "<thư mục Stock Lab>" && chmod +x "<thư mục Stock Lab>"/*.command
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  python3 server.py
else
  echo "Không tìm thấy python3 — mở thẳng file index.html bằng trình duyệt."
  open index.html
fi
