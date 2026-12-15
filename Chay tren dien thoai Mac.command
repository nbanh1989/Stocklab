#!/bin/bash
# Chạy Stock Lab cho điện thoại cùng Wi-Fi: mở http://<IP máy tính>:8000/mobile.html trên điện thoại.
# Lần đầu nếu macOS chặn ("unidentified developer"), mở Terminal và chạy:
#   cd ~/"Documents/AI Ung dung/Stock Lab" && xattr -dr com.apple.quarantine . && chmod +x *.command
# Nếu macOS hỏi cho phép kết nối đến, chọn Cho phép.
cd "$(dirname "$0")"
# Tìm Python 3 thật. /usr/bin/python3 trên macOS chỉ là "vỏ" khi chưa cài Command Line Tools
# (chạy nó sẽ hiện hộp thoại cài đặt), nên chỉ dùng khi xcode-select -p báo đã cài.
PY=""
for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do
  if [ -x "$p" ]; then PY="$p"; break; fi
done
if [ -z "$PY" ] && [ -x /usr/bin/python3 ] && xcode-select -p >/dev/null 2>&1; then PY=/usr/bin/python3; fi

if [ -n "$PY" ]; then
  "$PY" server.py --lan
else
  echo "Máy chưa có Python 3. Cách cài: chạy  xcode-select --install  (hoặc tải Python 3 ở python.org), rồi bấm đúp lại file này."
  echo "Trên điện thoại vẫn dùng được bản trên mạng: https://nbanh1989.github.io/Stocklab/"
  read -p "Nhấn Enter để đóng..."
fi
