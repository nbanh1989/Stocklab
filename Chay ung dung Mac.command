#!/bin/bash
# Bấm đúp file này trên macOS để chạy Stock Lab qua máy chủ cục bộ (đồng bộ máy tính–điện thoại, đẩy thông báo).
# Lần đầu nếu macOS chặn ("unidentified developer"), mở Terminal và chạy:
#   cd ~/"Documents/AI Ung dung/Stock Lab" && xattr -dr com.apple.quarantine . && chmod +x *.command
cd "$(dirname "$0")"
# Tìm Python 3 thật. /usr/bin/python3 trên macOS chỉ là "vỏ" khi chưa cài Command Line Tools
# (chạy nó sẽ hiện hộp thoại cài đặt), nên chỉ dùng khi xcode-select -p báo đã cài.
PY=""
for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do
  if [ -x "$p" ]; then PY="$p"; break; fi
done
if [ -z "$PY" ] && [ -x /usr/bin/python3 ] && xcode-select -p >/dev/null 2>&1; then PY=/usr/bin/python3; fi

if [ -n "$PY" ]; then
  "$PY" server.py
else
  echo "Máy chưa có Python 3 nên chưa chạy được máy chủ cục bộ."
  echo "Cách cài: chạy  xcode-select --install  (hoặc tải Python 3 ở python.org), rồi bấm đúp lại file này."
  echo "Trong lúc chờ: mở index.html (không đồng bộ, không đẩy thông báo) hoặc bản trên mạng https://nbanh1989.github.io/Stocklab/"
  open index.html
  read -p "Nhấn Enter để đóng..."
fi
