#!/usr/bin/env python3
"""Cảnh báo Stock Lab chạy theo lịch (GitHub Actions), gửi về điện thoại qua ntfy — không cần mở ứng dụng.

Đọc danh sách mã và mức giá trong canh-bao.json, lấy nến ngày (VNDirect, dự phòng DNSE), gửi tin khi:
  - Robot T+ vừa cho MUA hoặc BÁN (MACD/SMA20/khối lượng, giống ứng dụng)
  - giá chạm mức cắt lỗ / mục tiêu đã đặt
  - mã tăng/giảm mạnh trong phiên, VN-Index giảm mạnh
Tên kênh ntfy lấy từ biến môi trường NTFY_TOPIC (secret của kho), không ghi trong mã nguồn.
Mỗi cảnh báo chỉ gửi 1 lần/ngày (nhớ trong file trạng thái do Actions cache giữ lại).
Chỉ dùng thư viện chuẩn của Python.
"""
import json, os, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

VN = timezone(timedelta(hours=7))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, ".canh-bao-state", "sent.json")
UA = {"User-Agent": "Mozilla/5.0 (StockLab alerts)", "Accept": "application/json"}


def get(url, timeout=20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def candles(sym, days=200):
    now = int(time.time()); frm = now - days * 86400
    idx = sym in ("VNINDEX", "VN30", "HNX", "UPCOM")
    srcs = [
        ("VNDirect", f"https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol={sym}&from={frm}&to={now + 86400}"),
        ("DNSE", f"https://services.entrade.com.vn/chart-api/v2/ohlcs/{'index' if idx else 'stock'}?from={frm}&to={now + 86400}&symbol={sym}&resolution=1D"),
    ]
    for name, url in srcs:
        try:
            j = get(url)
            t = j.get("t") or []
            if not t:
                continue
            c = j["c"]; med = sorted(x for x in c[-20:] if x is not None)[len(c[-20:]) // 2] if c else 0
            k = 1000 if (not idx and med > 500) else 1  # đưa về nghìn đồng
            bars = [{"t": t[i], "o": (j["o"][i] or c[i]) / k, "h": (j["h"][i] or c[i]) / k, "l": (j["l"][i] or c[i]) / k,
                     "c": c[i] / k, "v": (j.get("v") or [0] * len(t))[i] or 0} for i in range(len(t)) if c[i] is not None]
            return bars, name
        except Exception as e:  # mạng, chặn, đổi định dạng
            print(f"  {sym}: {name} lỗi {e}", file=sys.stderr)
    return [], None


def ema(a, n):
    out, k, e = [], 2 / (n + 1), None
    for x in a:
        e = x if e is None else x * k + e * (1 - k)
        out.append(e)
    return out


def sma(a, n):
    return [None if i < n - 1 else sum(a[i - n + 1:i + 1]) / n for i in range(len(a))]


def tplus(bars):
    """Trạng thái Robot T+ ở 2 phiên cuối: 1 = điều kiện mua, -1 = điều kiện bán, 0 = không."""
    c = [b["c"] for b in bars]; v = [b["v"] for b in bars]
    m = [a - b for a, b in zip(ema(c, 12), ema(c, 26))]; sg = ema(m, 9); s20 = sma(c, 20); v20 = sma(v, 20)
    def st(i):
        if s20[i] is None or v20[i] is None:
            return 0
        if m[i] > sg[i] and c[i] > s20[i] and c[i] > bars[i]["o"] and v[i] >= 0.85 * v20[i]:
            return 1
        if m[i] < sg[i] and c[i] < s20[i]:
            return -1
        return 0
    return st(len(c) - 2), st(len(c) - 1)


def send(topic, title, msg, prio="default"):
    data = json.dumps({"topic": topic, "title": title, "message": msg, "priority": 4 if prio == "high" else 3,
                       "tags": ["chart_with_upwards_trend"]}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request("https://ntfy.sh", data=data, method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as r:
        r.read()


def fmt(p):
    return f"{p * 1000:,.0f}".replace(",", ".")


def main():
    topic = (os.environ.get("NTFY_TOPIC") or "").strip()
    if not topic:
        print("Chưa đặt NTFY_TOPIC (Settings → Secrets and variables → Actions). Bỏ qua.")
        return
    cfg = json.load(open(os.path.join(ROOT, "canh-bao.json"), encoding="utf-8"))
    today = datetime.now(VN).strftime("%Y-%m-%d")
    try:
        sent = json.load(open(STATE, encoding="utf-8"))
    except (OSError, ValueError):
        sent = {}
    sent = {k: v for k, v in sent.items() if v >= (datetime.now(VN) - timedelta(days=5)).strftime("%Y-%m-%d")}
    out = []  # (key, title, msg, prio)
    vi, src = candles("VNINDEX", 60)
    if len(vi) >= 2:
        pct = (vi[-1]["c"] / vi[-2]["c"] - 1) * 100
        if pct <= cfg.get("vnindex_giam_pct", -2):
            out.append(("VNINDEX|drop", "VN-Index giảm mạnh", f"VN-Index {vi[-1]['c']:.2f} ({pct:+.2f}%). Siết cắt lỗ, chưa mua mới.", "high"))
    ok = 0
    for sym in cfg.get("watchlist", [])[:30]:
        bars, src = candles(sym)
        if len(bars) < 40:
            continue
        ok += 1
        b, p = bars[-1], bars[-2]; pct = (b["c"] / p["c"] - 1) * 100
        prev, now = tplus(bars)
        if now == 1 and prev != 1:
            out.append((f"{sym}|tbuy", f"{sym}: Robot T+ cho MUA", f"Giá {fmt(b['c'])} ({pct:+.1f}%). Mở Stock Lab kiểm tra cổng xác suất và kế hoạch trước khi mua.", "default"))
        if now == -1 and prev != -1:
            out.append((f"{sym}|tsell", f"{sym}: Robot T+ báo BÁN", f"Giá {fmt(b['c'])} ({pct:+.1f}%): MACD dưới tín hiệu, thủng SMA20.", "high"))
        if pct <= cfg.get("giam_manh_pct", -4):
            out.append((f"{sym}|drop", f"{sym} giảm mạnh {pct:+.1f}%", f"Giá {fmt(b['c'])}.", "high"))
        if pct >= cfg.get("tang_manh_pct", 5):
            out.append((f"{sym}|jump", f"{sym} tăng mạnh {pct:+.1f}%", f"Giá {fmt(b['c'])}.", "default"))
        lv = (cfg.get("muc_gia") or {}).get(sym) or {}
        if lv.get("cat_lo") and b["c"] * 1000 <= lv["cat_lo"]:
            out.append((f"{sym}|stop", f"{sym} chạm mức cắt lỗ", f"Giá {fmt(b['c'])} ≤ {lv['cat_lo']:,.0f}".replace(",", "."), "high"))
        if lv.get("muc_tieu") and b["c"] * 1000 >= lv["muc_tieu"]:
            out.append((f"{sym}|target", f"{sym} chạm mục tiêu", f"Giá {fmt(b['c'])} ≥ {lv['muc_tieu']:,.0f}".replace(",", "."), "default"))
    if not ok and not vi:
        out.append(("SYS|nodata", "Stock Lab: không lấy được giá", "Máy chủ lịch không đọc được nguồn giá (VNDirect, DNSE). Cảnh báo tự động tạm dừng hôm nay.", "default"))
    n = 0
    for key, title, msg, prio in out:
        k = f"{today}|{key}"
        if k in sent:
            continue
        try:
            send(topic, title, msg, prio); sent[k] = today; n += 1
        except Exception as e:
            print("  gửi lỗi:", e, file=sys.stderr)
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    json.dump(sent, open(STATE, "w", encoding="utf-8"))
    print(f"{ok} mã đọc được, gửi {n} cảnh báo.")


if __name__ == "__main__":
    main()
