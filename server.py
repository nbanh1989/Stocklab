#!/usr/bin/env python3
"""
Máy chủ chạy ứng dụng Stock Lab trên máy của bạn (không cần cài thêm thư viện).

Cách dùng:
    python3 server.py            # mở http://localhost:8000 (chỉ máy này dùng được)
    python3 server.py 8080       # đổi cổng
    python3 server.py --lan      # cho điện thoại cùng mạng Wi-Fi mở được:
                                 #   http://<IP máy tính>:8000/mobile.html

Chức năng:
  1. Phục vụ các file của ứng dụng (index.html, js/, css/...).
  2. Làm "trạm trung chuyển" (/proxy?url=...) tới API dữ liệu được phép,
     dùng khi trình duyệt chặn gọi thẳng API (lỗi CORS).
"""
import http.server
import json
import socket
import socketserver
import sys
import threading
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

ARGS = [a for a in sys.argv[1:] if not a.startswith("-")]
LAN = "--lan" in sys.argv[1:]
PORT = int(ARGS[0]) if ARGS else 8000
ROOT = Path(__file__).resolve().parent
# Chỉ cho phép chuyển tiếp tới các máy chủ dữ liệu này (thêm vào nếu đổi nguồn dữ liệu)
ALLOWED_HOSTS = {
    "dchart-api.vndirect.com.vn",
    "api-finfo.vndirect.com.vn",
    "services.entrade.com.vn",
}
# Dữ liệu dùng chung giữa máy tính và điện thoại (tài khoản ảo, sổ khuyến nghị, danh mục...)
# và cấu hình kênh thông báo đẩy. Thư mục này KHÔNG được phục vụ ra ngoài.
DATA_DIR = ROOT / "du_lieu"
SYNC_FILE = DATA_DIR / "dong_bo.json"
NOTIFY_FILE = DATA_DIR / "thong_bao.json"
LOCK = threading.Lock()
MAX_BODY = 16 * 1024 * 1024


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, data):
    DATA_DIR.mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def http_post_json(url, payload, timeout=15):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "Content-Type": "application/json; charset=utf-8", "User-Agent": "StockLab"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8") or "{}")


def send_push(title, message, priority="default"):
    """Gửi thông báo đẩy tới điện thoại qua các kênh đã cấu hình (Telegram, ntfy)."""
    cfg = read_json(NOTIFY_FILE, {})
    out = {}
    tg = cfg.get("telegram") or {}
    if tg.get("token") and tg.get("chat_id"):
        try:
            text = ("🔔 " + title + "\n" + message) if title else message
            r = http_post_json("https://api.telegram.org/bot%s/sendMessage" % tg["token"],
                               {"chat_id": tg["chat_id"], "text": text[:4000], "disable_web_page_preview": True})
            out["telegram"] = "ok" if r.get("ok") else "lỗi: %s" % r.get("description", "")
        except Exception as e:  # mạng, token sai...
            out["telegram"] = "lỗi: %s" % e
    nt = cfg.get("ntfy") or {}
    if nt.get("topic"):
        try:
            server = (nt.get("server") or "https://ntfy.sh").rstrip("/")
            if not server.startswith("https://"):
                raise ValueError("máy chủ ntfy phải bắt đầu bằng https://")
            http_post_json(server, {"topic": nt["topic"], "title": title or "Stock Lab", "message": message[:4000],
                                    "priority": 5 if priority == "high" else 3, "tags": ["chart_with_upwards_trend"]})
            out["ntfy"] = "ok"
        except Exception as e:
            out["ntfy"] = "lỗi: %s" % e
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):  # in gọn hơn
        if "/proxy" in (self.path or ""):
            return
        sys.stderr.write("  %s\n" % (fmt % args))

    # ---------- tiện ích trả JSON ----------
    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            raise ValueError("Dữ liệu gửi lên rỗng hoặc quá lớn")
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def from_this_computer(self):
        return self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith("/du_lieu"):
            self.send_error(403, "Forbidden")
            return
        if path.startswith("/proxy"):
            return self.proxy()
        if path == "/api/ping":
            cfg = read_json(NOTIFY_FILE, {})
            return self.send_json({"ok": True, "lan": LAN, "local": self.from_this_computer(),
                                   "push": {"telegram": bool((cfg.get("telegram") or {}).get("chat_id")),
                                            "ntfy": bool((cfg.get("ntfy") or {}).get("topic"))}})
        if path == "/api/sync":
            keys = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("keys", [""])[0].split(",")
            with LOCK:
                db = read_json(SYNC_FILE, {})
            return self.send_json({k: db[k] for k in keys if k in db})
        if path == "/api/notify/config":
            cfg = read_json(NOTIFY_FILE, {})
            tg, nt = cfg.get("telegram") or {}, cfg.get("ntfy") or {}
            return self.send_json({"telegram": {"chat_id": tg.get("chat_id", ""), "hasToken": bool(tg.get("token"))},
                                   "ntfy": {"server": nt.get("server", "https://ntfy.sh"), "topic": nt.get("topic", "")},
                                   "canEdit": self.from_this_computer()})
        return super().do_GET()

    def do_HEAD(self):
        if urllib.parse.urlparse(self.path).path.startswith("/du_lieu"):
            self.send_error(403, "Forbidden")
            return
        return super().do_HEAD()

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        try:
            body = self.read_body()
        except ValueError as e:
            return self.send_json({"ok": False, "error": str(e)}, 400)
        if path == "/api/sync":
            # Đồng bộ theo phiên bản: chỉ nhận khi máy gửi đang ở đúng phiên bản mới nhất, nếu không trả 409 kèm bản mới
            key, base = str(body.get("key", "")), int(body.get("base") or 0)
            if not key or len(key) > 64:
                return self.send_json({"ok": False, "error": "thiếu khoá"}, 400)
            with LOCK:
                db = read_json(SYNC_FILE, {})
                cur = db.get(key) or {"ver": 0, "v": None}
                if base != cur["ver"]:
                    return self.send_json({"ok": False, "conflict": True, "ver": cur["ver"], "v": cur["v"]}, 409)
                db[key] = {"ver": cur["ver"] + 1, "v": body.get("v")}
                write_json(SYNC_FILE, db)
                return self.send_json({"ok": True, "ver": db[key]["ver"]})
        if path == "/api/notify":
            res = send_push(str(body.get("title", ""))[:200], str(body.get("message", ""))[:4000], body.get("priority", "default"))
            return self.send_json({"ok": bool(res) and all(v == "ok" for v in res.values()), "result": res,
                                   "error": "" if res else "Chưa cấu hình kênh thông báo (Telegram hoặc ntfy)"})
        if path == "/api/notify/config":
            if not self.from_this_computer():
                return self.send_json({"ok": False, "error": "Chỉ cấu hình được trên chính máy tính chạy server.py"}, 403)
            cfg = read_json(NOTIFY_FILE, {})
            tg = body.get("telegram") or {}
            old = cfg.get("telegram") or {}
            cfg["telegram"] = {"token": (tg.get("token") or old.get("token", "")).strip(), "chat_id": str(tg.get("chat_id", "")).strip()}
            nt = body.get("ntfy") or {}
            cfg["ntfy"] = {"server": (nt.get("server") or "https://ntfy.sh").strip(), "topic": str(nt.get("topic", "")).strip()}
            write_json(NOTIFY_FILE, cfg)
            return self.send_json({"ok": True})
        if path == "/api/notify/telegram-chat":
            # Lấy mã cuộc trò chuyện (chat_id) từ tin nhắn mới nhất bạn gửi cho bot
            if not self.from_this_computer():
                return self.send_json({"ok": False, "error": "Chỉ dùng được trên máy tính chạy server.py"}, 403)
            token = (body.get("token") or (read_json(NOTIFY_FILE, {}).get("telegram") or {}).get("token") or "").strip()
            try:
                req = urllib.request.Request("https://api.telegram.org/bot%s/getUpdates" % token, headers={"User-Agent": "StockLab"})
                with urllib.request.urlopen(req, timeout=15) as r:
                    j = json.loads(r.read().decode("utf-8"))
                chats = [u.get("message", {}).get("chat", {}) for u in j.get("result", []) if u.get("message")]
                if not chats:
                    return self.send_json({"ok": False, "error": "Chưa thấy tin nhắn nào. Mở Telegram, nhắn /start cho bot của bạn rồi thử lại."})
                c = chats[-1]
                return self.send_json({"ok": True, "chat_id": str(c.get("id")), "name": c.get("first_name") or c.get("title") or ""})
            except Exception as e:
                return self.send_json({"ok": False, "error": "Không gọi được Telegram: %s" % e})
        return self.send_json({"ok": False, "error": "Không có đường dẫn này"}, 404)

    def proxy(self):
        qs = urllib.parse.urlparse(self.path).query
        target = urllib.parse.parse_qs(qs).get("url", [""])[0]
        host = urllib.parse.urlparse(target).hostname or ""
        if not target.startswith("https://") or host not in ALLOWED_HOSTS:
            self.send_error(403, "Host not allowed")
            return
        try:
            req = urllib.request.Request(target, headers={
                "User-Agent": "Mozilla/5.0 (StockLab local proxy)",
                "Accept": "application/json, text/plain, */*",
            })
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read()
                self.send_response(r.status)
                self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
        except Exception as e:  # lỗi mạng
            self.send_error(502, "Upstream error")


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def lan_ip():
    """Địa chỉ IP của máy này trong mạng nội bộ (không gửi dữ liệu ra ngoài)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        try:
            return socket.gethostbyname(socket.gethostname())
        except OSError:
            return "127.0.0.1"
    finally:
        s.close()


def main():
    url = "http://localhost:%d/" % PORT
    try:
        httpd = Server(("0.0.0.0" if LAN else "127.0.0.1", PORT), Handler)
    except OSError:
        print("Cổng %d đang bận. Thử: python3 server.py %d%s" % (PORT, PORT + 1, " --lan" if LAN else ""))
        sys.exit(1)
    print("=" * 64)
    print("  Stock Lab đang chạy tại: " + url)
    if LAN:
        phone = "http://%s:%d/mobile.html" % (lan_ip(), PORT)
        print("")
        print("  ĐIỆN THOẠI (cùng mạng Wi-Fi) mở địa chỉ:")
        print("      " + phone)
        print("")
        print("  - Nếu máy tính hỏi cho phép kết nối đến, chọn Cho phép (Allow).")
        print("  - Chỉ dùng ở mạng tin cậy (nhà, văn phòng); đừng bật ở Wi-Fi công cộng.")
    print("  Nhấn Ctrl+C để dừng.")
    print("=" * 64)
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng.")


if __name__ == "__main__":
    main()
