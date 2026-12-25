# Stock Lab — Ứng dụng phân tích kỹ thuật cổ phiếu Việt Nam

Ứng dụng web chạy ngay trên máy (không cần cài đặt), mô phỏng bố cục tab **Kỹ thuật** của các công cụ phân tích chứng khoán phổ biến:
biểu đồ nến nhiều khung thời gian, 19 chỉ báo, 6 robot tín hiệu, công cụ vẽ, **Hội đồng 9 agent** cho điểm mua/bán và tỷ trọng gợi ý theo 3 kỳ hạn (vẽ thẳng lên biểu đồ), và phần **Phân tích mã** (hội đồng agent, tổng quan kỹ thuật, sóng & mô hình, bối cảnh dòng tiền, lịch sử robot, bộ lọc nhiều mã).

Bổ sung: **rà soát & tối ưu** lịch sử khuyến nghị (xác suất thắng/thua, kiểm tra ngoài mẫu), **sổ khuyến nghị thực tế**, **danh mục đề xuất mua** NH/TH/DH có bộ quy tắc sàng lọc, **2 tài khoản ảo 1 tỷ** (bạn tự giao dịch và Robot tự giao dịch) để so sánh theo T+/NH/TH/DH, **cảnh báo thời gian thực** cho danh mục theo dõi và danh mục đang đầu tư (đẩy về điện thoại qua Telegram/ntfy), và **giao diện điện thoại** `mobile.html` đồng bộ dữ liệu với máy tính.

Toàn bộ mã nguồn là HTML/CSS/JavaScript thuần, chia thành các file nhỏ có chú thích tiếng Việt để bạn tự sửa.

> Đây là công cụ tham khảo kỹ thuật. Tín hiệu, mô hình và khuyến nghị do máy tự tính từ dữ liệu quá khứ, **không phải khuyến nghị đầu tư**.

---

## 1. Cách chạy

| Cách | Làm gì | Khi nào dùng |
|---|---|---|
| **A. Mở trực tiếp** | Bấm đúp `index.html` (nên dùng Chrome hoặc Edge) | Nhanh nhất, đủ cho hầu hết trường hợp |
| **B. Bấm đúp file chạy** | macOS: `Chay ung dung Mac.command` · Windows: `Chay ung dung Windows.bat` | Khi cách A báo **DỮ LIỆU MẪU** (trình duyệt chặn gọi API) |
| **C. Dòng lệnh** | `python3 server.py` rồi mở `http://localhost:8000` | Như cách B |
| **D. Điện thoại** | Trên máy tính bấm đúp `Chay tren dien thoai Mac.command` (Windows: `Chay tren dien thoai Windows.bat`) hoặc `python3 server.py --lan`; trên điện thoại (cùng Wi-Fi) mở địa chỉ `http://192.168.x.x:8000/mobile.html` mà cửa sổ in ra | Xem giá, khuyến nghị, đặt lệnh ảo, nhận cảnh báo trên điện thoại |

- **Nên dùng cách B/C/D** từ nay: chỉ khi chạy qua `server.py` thì máy tính và điện thoại mới **dùng chung dữ liệu** (tài khoản ảo, sổ khuyến nghị, danh mục, thông số tối ưu) và mới **gửi được thông báo đẩy**.

- Lần đầu mở file `.command` trên macOS: bấm **chuột phải → Mở (Open)** nếu máy báo chặn.
- Cách B/C cần Python 3 (macOS thường có sẵn; nếu chưa có, macOS sẽ gợi ý cài Command Line Tools).
- Cần kết nối Internet để lấy giá. Nếu mất mạng, ứng dụng tự chuyển sang **dữ liệu mẫu** (có nhãn vàng cảnh báo) để bạn vẫn xem được giao diện.

## 2. Tính năng chính

**Thanh trên cùng**: băng giá chạy (VN-Index, VN30, HNX, HNX30, UPCOM + danh mục theo dõi), ô tìm mã có gợi ý, trạng thái phiên, đổi giao diện sáng/tối, **Xuất dữ liệu** (CSV / ảnh PNG / sao lưu cấu hình), **Nhập cấu hình**.

**Biểu đồ**
- Khung thời gian: 1m · 5m · 15m · 1h · D · W · M; loại: nến Nhật, Heikin Ashi, thanh OHLC, đường, vùng.
- Nhiều tab mã; **So sánh** với mã/chỉ số khác (thang tự chuyển sang %).
- Khung chỉ báo riêng có nút ⚙ (thông số) ▲ ▼ (đổi thứ tự) ⛶ (phóng to) ✕ (tắt); kéo mép trên để đổi độ cao.
- Thang giá: % · log · tự động; khoảng xem: 1n · 5n · 1t · 3t · 6t · 1y · 5y · Tất cả.
- Công cụ vẽ: đường xu hướng, đường ngang, hình hộp, Fibonacci, thước đo %, ghi chú chữ; khoá/xoá; hoàn tác (Ctrl/Cmd+Z). Nét vẽ được lưu theo từng mã.
- Chụp ảnh biểu đồ, toàn màn hình. Gõ chữ ở bất kỳ đâu để tìm mã.

**18 chỉ báo** (menu **fx Các chỉ báo & Chiến lược**)
- Xu hướng: MA (tuỳ chỉnh nhiều đường SMA/EMA/WMA), EMA 9/21/50/200, Ichimoku, T+ (H4/L4), Parabolic SAR, ATR Trailing Stop
- Đo lường: Bollinger Bands, ZigZag + hỗ trợ/kháng cự tự động (nút **Mẫu hình**), ATR
- Dòng tiền: Khối lượng + MA20, MCDX (cá mập/đầu cơ/nhỏ lẻ), MFI, OBV
- Dao động: MACD, RSI, Stochastic
- Định giá: P/E và P/B lịch sử kèm dải trung bình ±1σ/±2σ

**6 robot tín hiệu** (hàng nút dưới thanh công cụ; chuột phải để chỉnh tham số)
Robot T+ (MACD 12/26/9 trên đường tín hiệu + giá trên SMA20 + nến tăng + khối lượng ≥ 0,85 lần TB 20 phiên; bán khi MACD dưới tín hiệu và thủng SMA20, kỷ luật T+2) · Robot 1 (giao cắt DEMA) · Robot 2 (phá đỉnh/đáy N phiên) · Phân kỳ MACD · Phân kỳ RSI · Cắt MA 20/50.

**Phân tích mã** (bên dưới biểu đồ)
- *Tổng quan kỹ thuật*: RSI, MACD, Stochastic, MFI, ATR, hệ thống MA, Pivot (Classic/Fibonacci), Bollinger, khuyến nghị tổng hợp 10 tiêu chí, trần/tham chiếu/sàn, khối ngoại, định giá.
- *Sóng & mô hình*: cấu trúc sóng ZigZag, Fibonacci, mô hình giá (phá nền, trendline, hai đáy/hai đỉnh, Bollinger co thắt), thống kê sóng lịch sử, hỗ trợ/kháng cự.
- *Bối cảnh dòng tiền*: sức mạnh so với VN-Index (điểm RS), vị thế so với MA, thanh khoản, MCDX, khối ngoại 20 phiên, rủi ro (ATR%, biến động, sụt giảm tối đa, beta).
- *Lịch sử robot*: kiểm định đơn giản từng robot (số lệnh, tỷ lệ thắng, lợi nhuận) và danh sách tín hiệu gần nhất.
- *Bộ lọc tín hiệu*: quét VN30 / danh mục theo dõi / danh sách tự nhập, sắp xếp theo điểm kỹ thuật, tín hiệu robot, RS, mô hình.

**Thanh bên phải**: tổng quan mã, mức giá (phân bổ khối lượng – POC), sự kiện quyền, danh mục theo dõi, ghi chú theo mã.

## 2b. Hội đồng Agent — ra quyết định mua/bán theo 3 kỳ hạn

Thay vì tin vào một chỉ báo, ứng dụng cho **9 agent**, mỗi agent theo một trường phái, cùng chấm điểm mã đang xem từ −100 (bán mạnh) đến +100 (mua mạnh). Điểm đồng thuận của mỗi kỳ hạn là trung bình có trọng số của các agent liên quan (agent thiếu dữ liệu được bỏ qua). Thang hiển thị 0–100 = (điểm + 100) / 2.

| Agent | Trường phái | Đọc gì | NH | TH | DH |
|---|---|---|---|---|---|
| 📈 Xu hướng | Weinstein (giai đoạn 2), Faber (MA200) | Giá vs MA50/150/200, độ dốc MA200 | | 20% | 30% |
| 🚀 Động lượng | Jegadeesh–Titman, George–Hwang | Lợi suất 6–12 tháng, cách đỉnh 52 tuần, sức mạnh vs VN-Index | | 25% | 15% |
| 🏆 Mẫu hình tăng trưởng | Minervini (Trend Template), O'Neil | 8 tiêu chí cổ phiếu dẫn dắt, phá nền có khối lượng | 10% | 20% | |
| ⚡ Lướt sóng T+ | MACD, EMA20, Stochastic, Robot T+ | Động lượng ngắn hạn | 30% | | |
| ↩️ Đảo chiều ngắn | Connors RSI(2), Bollinger | Mua nhịp chỉnh sâu trong xu hướng tăng, chốt khi quá mua | 15% | | |
| 🌊 Dòng tiền | OBV, MFI, MCDX, khối ngoại | Phiên tích luỹ/phân phối, tiền lớn vào/ra | 20% | 10% | |
| 💰 Định giá | Fama–French (giá trị) | P/E, P/B so với lịch sử 5 năm của chính mã | | | 30% |
| 🌐 Thị trường chung | O'Neil "M" | VN-Index so với MA50/MA200, ngày phân phối | 15% | 15% | 10% |
| 🛡️ Quản trị rủi ro | Moreira–Muir (biến động) | ATR%, giá giãn khỏi MA20, sụt giảm, thanh khoản | 10% | 10% | 15% |

**Hành động theo điểm đồng thuận (0–100), ngưỡng riêng từng kỳ hạn** (mặc định; sau khi Rà soát & tối ưu có thể khác):

| Kỳ hạn | MUA MẠNH | MUA | THEO DÕI | GIẢM TỶ TRỌNG | BÁN |
|---|---|---|---|---|---|
| Ngắn hạn | ≥ 75 | ≥ 65 | > 47,5 | > 35 | ≤ 35 |
| Trung hạn | ≥ 72,5 | ≥ 62,5 | > 45 | > 32,5 | ≤ 32,5 |
| Dài hạn | ≥ 70 | ≥ 60 | > 40 | > 27,5 | ≤ 27,5 |

Nếu bật bộ lọc thị trường (do tối ưu chọn), MUA/MUA MẠNH bị hạ xuống THEO DÕI khi thị trường chung xấu.

**Kế hoạch giao dịch** cho từng kỳ hạn (vẽ thành hộp bên phải nến cuối khi bấm NH/TH/DH):
- *Vùng mua*: NH quanh EMA20 · TH quanh MA20/MA50 hoặc trong 5% trên đỉnh nền khi phá nền · DH quanh MA200.
- *Cắt lỗ*: theo ATR (NH 1,5 · TH 2,5 · DH 3,5 lần ATR) kết hợp đáy gần/MA hỗ trợ, không quá 7% / 10% / 18%.
- *Mục tiêu*: MT1 = 1,5R / 2R / 2R (lùi về kháng cự gần nếu có), MT2 = 3R / 3,5R / 4R; DH cộng thêm mức giá nếu P/E quay về trung bình 5 năm. (R = giá vào − cắt lỗ.)

**Tỷ trọng gợi ý (định cỡ vị thế theo rủi ro):**
`số CP = vốn × %rủi ro mỗi lệnh ÷ (giá vào − cắt lỗ)`, giới hạn tỷ trọng tối đa mỗi mã, nhân hệ số đồng thuận (MUA MẠNH ×1, MUA ×0,7, THEO DÕI ×0,25 thăm dò) và hệ số thị trường (×1 / 0,75 / 0,5 / 0,25), làm tròn lô 100 CP; chia 3 lần giải ngân 50% – 30% – 20% (thăm dò → xác nhận → gia tăng). Bộ lọc tín hiệu chỉ phân bổ cho **N mã** điểm trung hạn cao nhất và co tỷ trọng nếu tổng vượt 100% vốn. Đổi vốn, % rủi ro, tỷ trọng tối đa, số mã tối đa, phí, thuế trong **Vốn & rủi ro**.

**Kiểm định trên chính mã đang xem** (khoảng 10 năm nến ngày): tín hiệu tính ở giá đóng cửa, lệnh khớp ở giá mở cửa phiên sau; MUA khi điểm đồng thuận vượt ngưỡng vào (NH 30, TH 25, DH 20 trên thang −100..100), BÁN khi xuống dưới ngưỡng ra (−5 / −10 / −20) hoặc chạm cắt lỗ động theo ATR; nắm giữ tối thiểu 2 phiên (T+2); trừ phí mỗi chiều và thuế bán 0,1%. Bảng quyết định hiển thị số lệnh, tỷ lệ thắng, lợi nhuận trung bình, sụt giảm lớn nhất và so với mua-và-giữ. **Kết quả quá khứ không bảo đảm tương lai** — dùng nó để biết robot có hợp với mã đó không, đừng coi là xác suất thắng chắc chắn.

**An toàn**: khi ứng dụng phải dùng dữ liệu mẫu (mất kết nối), mọi khuyến nghị, kế hoạch và tỷ trọng đều bị khoá. Trong giờ giao dịch, kết quả được gắn nhãn **⏳ tạm tính** vì nến ngày chưa đóng; tín hiệu chỉ được xác nhận theo giá đóng cửa.

**Cảnh báo thời gian thực**: xem mục 2f.

**Quy định thị trường Việt Nam đã tính đến**: biên độ ±7% (HOSE), ±10% (HNX), ±15% (UPCoM); lô chẵn 100 CP; thanh toán T+2; thuế 0,1% trên giá bán (Luật Thuế TNCN 2025, hiệu lực 1/7/2026). Bước giá dùng để làm tròn kế hoạch theo quy tắc HOSE (10/50/100 đồng).

**Chỉnh hội đồng**: trọng số, ngưỡng hành động, hệ số ATR, R của mục tiêu nằm ở phần `CẤU HÌNH` đầu file `js/agents.js`; điều kiện của từng agent nằm trong mảng `AGENTS` (mỗi agent một hàm `run`).

### Tài liệu nền tảng

Các agent được thiết kế theo những phương pháp đã được nghiên cứu hoặc phổ biến trong giới giao dịch. Ghi chú "(chưa đọc toàn văn)" nghĩa là tôi mới dựa vào phần tóm tắt, chưa đối chiếu toàn bộ bài.

- Động lượng theo chiều ngang: [Jegadeesh & Titman 1993](https://doi.org/10.1111/j.1540-6261.1993.tb04702.x) (chưa đọc toàn văn)
- Động lượng theo chuỗi thời gian: [Moskowitz, Ooi & Pedersen 2012](https://doi.org/10.1016/j.jfineco.2011.11.003) (chưa đọc toàn văn)
- Đỉnh 52 tuần: [George & Hwang 2004](https://doi.org/10.1111/j.1540-6261.2004.00695.x) (chưa đọc toàn văn)
- Đảo chiều ngắn hạn: [Jegadeesh 1990](https://doi.org/10.1111/j.1540-6261.1990.tb05110.x) (chưa đọc toàn văn)
- Quy tắc đường trung bình: [Brock, Lakonishok & LeBaron 1992](https://doi.org/10.1111/j.1540-6261.1992.tb04681.x) (chưa đọc toàn văn); [Faber 2007](https://doi.org/10.3905/jwm.2007.674809) (chưa đọc toàn văn); [Han, Yang & Zhou 2013](https://doi.org/10.1017/S0022109013000586) (chưa đọc toàn văn)
- Tổng quan về hiệu quả phân tích kỹ thuật: [Park & Irwin 2007](https://doi.org/10.1111/j.1467-6419.2007.00519.x) (chưa đọc toàn văn); thị trường Việt Nam: [Metghalchi 2013](https://doi.org/10.5750/jpm.v7i2.632) (chưa đọc toàn văn)
- Rủi ro sụp đổ của động lượng → lý do có agent Thị trường chung: [Daniel & Moskowitz 2016](https://doi.org/10.1016/j.jfineco.2015.12.002) (chưa đọc toàn văn)
- Điều chỉnh theo biến động: [Moreira & Muir 2017](https://doi.org/10.1111/jofi.12513) (chưa đọc toàn văn)
- Giá trị và chất lượng: [Fama & French 1992](https://doi.org/10.1111/j.1540-6261.1992.tb04398.x) (chưa đọc toàn văn); [Asness, Frazzini & Pedersen 2018](https://doi.org/10.1007/s11142-018-9470-2) (chưa đọc toàn văn)
- Giao dịch quá nhiều làm giảm lợi nhuận: [Barber & Odean 2000](https://doi.org/10.1111/0022-1082.00226) (chưa đọc toàn văn)
- Sách thực hành: W. O'Neil — *How to Make Money in Stocks* (CAN SLIM); M. Minervini — *Trade Like a Stock Market Wizard* (Trend Template, VCP); S. Weinstein — *Secrets for Profiting in Bull and Bear Markets* (4 giai đoạn); L. Connors & C. Alvarez — *Short Term Trading Strategies That Work* (RSI(2)).

## 2c. Rà soát lịch sử khuyến nghị & tối ưu (tab **Rà soát & Tối ưu**)

- Chọn rổ (VN30 · danh mục theo dõi · mã đang xem) → **Rà soát & tối ưu**. Ứng dụng tải ~11 năm nến ngày, cho Hội đồng chấm lại **từng phiên**, mô phỏng mọi lệnh mua/bán theo đúng quy tắc (khớp giá mở cửa phiên sau, T+2, phí, thuế, cắt lỗ động).
- Chia thời gian **70% đầu để dò thông số** (trong mẫu) và **30% gần nhất để kiểm tra** (ngoài mẫu). Dò 216 tổ hợp mỗi kỳ hạn: ngưỡng mua, ngưỡng bán, hệ số cắt lỗ ATR, có/không lọc thị trường, 4 bộ trọng số (cân bằng · an toàn · theo xu hướng · theo dòng tiền).
- Mỗi kỳ hạn hiện: số lệnh, **xác suất thắng kèm khoảng tin cậy 95% (Wilson)**, lãi TB lệnh thắng / lỗ TB lệnh thua, kỳ vọng mỗi lệnh, hệ số lãi, tỷ lệ chạm MT1 trước cắt lỗ, tỷ lệ bị cắt lỗ, số phiên giữ TB.
- Chỉ **chấp nhận** thông số mới khi ngoài mẫu có đủ lệnh, kỳ vọng > 0 và tốt hơn mặc định; nếu không thì giữ mặc định và ghi rõ lý do. Bấm **Áp dụng cho khuyến nghị từ phiên …** để dùng; **Khôi phục mặc định** để bỏ.
- **Độ hợp từng mã**: mã có ≥ 8 lệnh lịch sử mà kỳ vọng âm → tỷ trọng gợi ý tự giảm 50% (bảng quyết định có cảnh báo).
- **Sổ khuyến nghị thực tế** (cuối tab): tự ghi mỗi khuyến nghị MUA/MUA MẠNH thật (mã đang xem + danh mục theo dõi) từ hôm nay, tự chấm khi có nến mới: khớp khi giá về vùng mua trong 5/10/20 phiên (NH/TH/DH); sau T+2 chạm MT1 = thắng, chạm cắt lỗ = thua (cùng phiên tính thua), quá 20/120/250 phiên = hết hạn. Xuất CSV được.

## 2d. Danh mục đề xuất mua (tab **Đề xuất mua**)

Hội đồng chấm cả rổ (VN30 + danh mục theo dõi · VN30 · VN100 · danh mục theo dõi), rồi **mỗi kỳ hạn chỉ nhận mã đạt tất cả quy tắc**:

| Quy tắc | Ngắn hạn | Trung hạn | Dài hạn |
|---|---|---|---|
| Hội đồng kỳ hạn đó cho MUA / MUA MẠNH | ✓ | ✓ | ✓ |
| % agent cùng chiều tăng | ≥ 50% | ≥ 50% | ≥ 50% |
| Điểm thị trường chung | ≥ −30 | ≥ −30 | ≥ −50 |
| Giá trị giao dịch TB 20 phiên | ≥ 20 tỷ | ≥ 10 tỷ | ≥ 5 tỷ |
| Giá đóng cửa trên | EMA20 | MA50 | MA200 |
| Giá còn trong vùng mua (≤ cận trên + 2%) | ✓ | ✓ | ✓ |
| Tăng tối đa 5 phiên (chống mua đuổi) | 10% | 15% | 20% |
| Lời/lỗ đến MT1 tối thiểu | 1,5 | 1,8 | 2,0 |
| Cắt lỗ tối đa dưới giá vào | 7% | 10% | 18% |
| Hệ thống từng có lãi trên chính mã (≥ 5/5/3 lệnh; chưa đủ thì bỏ qua) | ✓ | ✓ | ✓ |
| Định giá không đắt (agent Giá trị ≥ −10) | | | ✓ |

Xếp theo điểm đồng thuận, lấy tối đa *Số mã tối đa* (Vốn & rủi ro), tỷ trọng theo rủi ro, tổng ≤ 100%, còn lại giữ tiền. Có danh sách **Gần đạt** (trượt 1–2 quy tắc, ghi rõ trượt gì) và nút **Mua ảo** trên từng mã. Sửa ngưỡng trong bảng `RULES` đầu file `js/screener.js`.

**Danh mục Lướt T+** (tab đầu tiên, 2–15 phiên) — mã phải đạt tất cả:
1. Robot T+ vừa cho MUA (hôm nay hoặc phiên trước): MACD (12,26,9) trên đường tín hiệu, giá đóng cửa trên MA20, nến tăng, khối lượng ≥ 0,85 lần trung bình 20 phiên;
2. Hội đồng ngắn hạn không khuyến nghị BÁN; 3. thị trường chung ≥ −30; 4. thanh khoản ≥ 20 tỷ/phiên;
5. giá cách MA20 ≤ 6% (không mua đuổi); 6. trong phiên chưa tăng quá 5% (tránh mua sát trần);
7. không có cảnh báo bán/phân phối trên mã, VN-Index dưới ngưỡng phiên phân phối;
8. tín hiệu T+ đã kiểm định có lợi thế trên dữ liệu VN và xác suất chạm MT1 trước cắt lỗ ≥ 50% (mã từng phản ứng kém với T+ bị loại).

Kế hoạch T+: mua quanh giá hiện tại ±1%, cắt lỗ min(1,5 ATR, 7%), MT1 = 1,5R, MT2 = 3R (đúng cách đo xác suất ở 2h), bán khi có tín hiệu BÁN T+ hoặc giữ quá 15 phiên; hàng về T+2. Xếp theo xác suất thắng. Mọi mã đang có tín hiệu MUA T+ mà chưa đạt được liệt kê riêng, ghi rõ trượt quy tắc nào. Kết quả kiểm định 10 năm VN30 (15/12/2026): tín hiệu T+ chạm MT1 trước cắt lỗ 38%, bằng vào lệnh ngẫu nhiên (38%) → **chưa có lợi thế**, nên theo nguyên tắc xác suất cao danh mục T+ thường để trống; ô **T+ tham khảo** cho phép bỏ qua cổng xác suất riêng cho T+ (rủi ro cao, Robot ngăn T+ cũng theo). Robot ngăn T+ dùng đúng bộ quy tắc này (`Screener.tplusCheck`). Sửa ở `RULES.tplus`.

**Rà soát theo thời gian thực**: trong giờ giao dịch (8:55–15:05), khi app đang mở, danh mục tự lọc lại mỗi 5 phút trên giá đang khớp (chọn 3/5/10/15 phút hoặc Tắt ở ô *Tự lọc lại trong phiên*), gắn nhãn "⏳ tạm tính", và **báo ngay** (trong app, thông báo điện thoại, Telegram/ntfy nếu đã cài) khi có mã **mới** đạt đủ quy tắc, kèm vùng mua, cắt lỗ, MT1, xác suất. Ngoài giờ, app tự lọc lại một lần sau khi phiên đóng cửa để có danh mục chính thức cho phiên sau. Danh mục theo dõi trên điện thoại có thêm nhãn **T+ M / T+ B** (Robot T+ vừa cho mua / đang báo bán).

## 2e. Tài khoản ảo & Robot (tab **Tài khoản ảo**)

Mặc định có 2 tài khoản, mỗi tài khoản **1 tỷ đồng**:

- **Tự giao dịch** — bạn đặt lệnh ảo (nút **Đặt lệnh ảo**, **Mua ảo** ở bảng quyết định / danh mục đề xuất, **Bán** ở từng vị thế), chọn kỳ hạn **T+ / NH / TH / DH** cho mỗi lệnh để so sánh. Có thể bật **Tự cắt lỗ** (giống lệnh điều kiện ở công ty chứng khoán).
- **Robot tự động** — chia 4 ngăn vốn 25% (T+, NH, TH, DH). Sau mỗi phiên Robot chấm rổ mã, chọn mã đạt đủ quy tắc Danh mục đề xuất (ngăn T+ dùng tín hiệu Robot T+: MACD trên đường tín hiệu, giá trên MA20, nến tăng, khối lượng ≥ 0,85 lần TB 20 phiên, thanh khoản ≥ 20 tỷ), đặt **lệnh giới hạn cho phiên sau ở cận trên vùng mua** (không mua đuổi). Trong phiên: khớp lệnh, **cắt lỗ** khi giá chạm mức cắt lỗ (sau T+2). Cuối phiên: dời cắt lỗ theo ATR, bán khi Hội đồng hạ khuyến nghị (T+: tín hiệu bán T+ hoặc giữ quá 15 phiên). Giới hạn rủi ro: một mã tối đa 20% tài sản trên mọi ngăn, không mua lại mã vừa cắt lỗ trong 5 phiên. Chỉnh trong **Cài đặt Robot**.
- **So sánh**: đường tài sản hai tài khoản và VN-Index; bảng lãi/lỗ (đã chốt + đang mở, sau phí thuế), số lệnh đóng, tỷ lệ thắng, lãi TB mỗi lệnh theo **T+ / NH / TH / DH** và tổng.

Quy tắc mô phỏng: lô 100; phí mỗi chiều và thuế bán lấy từ Vốn & rủi ro (mặc định 0,15% và 0,1%); mua phiên D bán được từ phiên D+2; lệnh thị trường trong giờ khớp giá gần nhất, ngoài giờ thành ATO phiên sau; LO hết hiệu lực cuối phiên (kiểm tra lại bằng nến 5 phút sau lúc đặt); tiền bán dùng được ngay (giả định ứng trước, bỏ qua phí ứng); không mô phỏng độ sâu sổ lệnh và trượt giá. Robot chỉ chạy khi ứng dụng đang mở; mở lại sẽ **xử lý bù** các phiên đã qua, mỗi phiên chỉ dùng dữ liệu có đến phiên đó. **Đặt lại** tài khoản để bắt đầu lại (Robot có tuỳ chọn *chạy thử lùi 1/3/6 tháng* để xem cách nó hoạt động — không dùng để so sánh với tài khoản bắt đầu hôm nay). Khi đang dùng dữ liệu mẫu, tài khoản ảo tạm dừng.

## 2f. Cảnh báo thời gian thực & thông báo đẩy (tab **Cảnh báo**, nút 🔔)

- **Danh mục đang đầu tư** (vị thế trong tài khoản tự giao dịch): ⛔ chạm cắt lỗ · ⚠️ còn cách cắt lỗ ≤ 1,5% · 🎯 đạt MT1 / MT2 (gợi ý chốt một phần, dời cắt lỗ về giá vốn) · 🔻 Hội đồng hạ xuống GIẢM/BÁN ở đúng kỳ hạn vị thế · 🔻 tín hiệu bán T+ · 📦 hàng T+2 đã về. Kèm số cổ phiếu bán được ngay.
- **Danh mục theo dõi**: khuyến nghị NH/TH/DH đổi trạng thái (VD THEO DÕI → MUA), mã đang xem vào vùng mua / chạm cắt lỗ / mục tiêu.
- **Robot & lệnh ảo**: lệnh Robot đặt cho phiên tới (gộp 1 tin), khớp, cắt lỗ; lệnh ảo của bạn khớp.
- **Nhắc giờ phiên**: 8:45 (trước ATO) và 14:20 (trước ATC) tóm tắt vị thế gần cắt lỗ, lệnh chờ, danh mục đề xuất.
- Kênh: danh sách cảnh báo trong ứng dụng (số chưa đọc trên nút 🔔), âm thanh, rung (điện thoại), thông báo hệ thống của trình duyệt, và **đẩy về điện thoại qua Telegram hoặc ntfy** — nhận được cả khi đã tắt ứng dụng trên điện thoại, **miễn là máy tính đang mở Stock Lab (chạy qua server.py) trong giờ giao dịch**. Nên bật "gửi đẩy" ở một thiết bị (máy tính) để không nhận trùng.
- Cài Telegram (5 phút): Telegram → **@BotFather** → `/newbot` → dán *token* vào tab Cảnh báo trên máy tính → mở bot vừa tạo, bấm **Start** → **Lấy tự động** chat ID → **Lưu** → **Gửi thử**. Hoặc cài ứng dụng **ntfy**, bấm *Tạo ngẫu nhiên* tên kênh, **Lưu**, rồi đăng ký đúng tên kênh trong ứng dụng ntfy. Token lưu ở `du_lieu/thong_bao.json` trên máy tính (thư mục này không được phục vụ ra mạng).
- Giới hạn trung thực: giá lấy bằng cách hỏi API công khai mỗi 5–60 giây (không phải luồng khớp lệnh), có thể trễ; trình duyệt có thể làm chậm tab chạy nền; máy tính ngủ thì không có cảnh báo.

## 2g. Giao diện điện thoại (`mobile.html`)

Thanh dưới: **Quyết định** (giá, trần/TC/sàn, biểu đồ 90 phiên có vùng mua/cắt lỗ/mục tiêu, bảng quyết định, nút Mua ảo) · **Biểu đồ** (nến, khung thời gian, kế hoạch NH/TH/DH, bật tắt chỉ báo) · **Thị trường** (Đề xuất mua · Theo dõi kèm điểm NH/TH/DH) · **Tài khoản** (Tự giao dịch · Robot · So sánh) · **Thêm** (Cảnh báo · Rà soát · Cài đặt). Đèn góc phải: xanh nhấp nháy = đang cập nhật trực tiếp; vàng = chờ/dữ liệu mẫu; đỏ = mất kết nối. Làm mới giá 5–60 giây (mặc định 10). Cài như ứng dụng: iPhone (Safari) → Chia sẻ → *Thêm vào MH chính* (cần iOS 16.4+ để nhận thông báo hệ thống); Android (Chrome) → ⋮ → *Thêm vào màn hình chính*.

**Cài như app iPhone dùng mọi lúc (cả 4G, không cần máy tính bật)**: đăng thư mục Stock Lab lên một máy chủ trang tĩnh có HTTPS (thư mục đã có sẵn `netlify.toml` và hàm trung chuyển `netlify/functions/proxy.mjs` cho Netlify). Mở `https://<tên-trang>.netlify.app` trên iPhone bằng Safari (tự chuyển sang giao diện điện thoại) → Chia sẻ → *Thêm vào MH chính*. Khi chạy kiểu này: giá lấy thẳng từ điện thoại, tài khoản ảo/sổ khuyến nghị lưu trên điện thoại (chuyển qua lại bằng Xuất/Nhập cấu hình), cảnh báo hiện khi app đang mở; thông báo đẩy Telegram và đồng bộ tự động vẫn cần máy tính chạy `server.py`.

**Đồng bộ máy tính ↔ điện thoại**: khi chạy qua `server.py`, tài khoản ảo, sổ khuyến nghị, thông số tối ưu, danh mục đề xuất, nhật ký cảnh báo, danh mục theo dõi, vốn & rủi ro được lưu chung ở `du_lieu/dong_bo.json` trên máy tính, tự cập nhật 20 giây/lần; hai máy cùng sửa thì tự gộp.

## 2h. Mẫu hình chuyên gia & cổng "MUA – XÁC SUẤT CAO" (`js/setups.js`)

**21 mẫu hình / tín hiệu được viết thành quy tắc** (mỗi cái ghi rõ của ai):
- Mua: Pocket pivot (Morales & Kacher), Phá nền có khối lượng (O'Neil – CAN SLIM), VCP (Minervini), Điều chỉnh về EMA21 (Minervini/Weinstein), RSI(2) quá bán trên MA200 (Connors), Squeeze (John Carter), Spring (Wyckoff), Đường RS lập đỉnh trước giá (IBD), Sát đỉnh 52 tuần (George & Hwang), Bắt đầu giai đoạn 2 (Weinstein), Giao cắt vàng, Robot T+ (MACD & SMA20, RVOL ≥ 0,85).
- Bán / phân phối (phát hiện sớm): Phiên phân phối dồn dập ≥ 5/25 phiên (O'Neil), Churning, Tăng nóng kiệt sức, Thủng MA50 với khối lượng lớn, Upthrust (Wyckoff), Phân kỳ OBV (Granville), Phá nền thất bại, Giao cắt tử thần, Tín hiệu bán T+. Thêm bộ đếm **phiên phân phối của VN-Index** để biết thị trường chung có đang bị xả.

**Kiểm định trên dữ liệu VN** (tab *Rà soát & Tối ưu* → *Kiểm định mẫu hình*; tự chạy lại mỗi 7 ngày): ~10 năm, các mã VN30 + danh mục theo dõi. Mỗi tín hiệu mua được đo: vào ở giá mở cửa phiên sau, cắt lỗ = min(k × ATR, trần %) theo kỳ hạn, mục tiêu MT1 = 1,5R (NH) / 2R (TH, DH); chỉ được bán từ T+2; cùng phiên chạm cả hai thì tính thua; đã trừ phí + thuế. Tín hiệu bán được đo bằng "giá giảm 1R trước khi tăng 1R". So với **mốc ngẫu nhiên** (vào lệnh đều đặn mỗi 5 phiên với cùng luật). Mẫu hình chỉ được dùng ("Có lợi thế") khi: ≥ 30 lần xuất hiện, **cận dưới khoảng tin cậy 95% (Wilson) cao hơn mốc ngẫu nhiên**, và lợi nhuận trung bình > 0. Kết quả tách theo thị trường chung tăng (VN-Index > MA200) / giảm, và theo từng mã.

**Cổng khuyến nghị cuối — chỉ "MUA – XÁC SUẤT CAO" khi đủ 7 điều kiện**:
1. Hội đồng Agent của kỳ hạn đó cho MUA; 2. ≥ 66% agent cùng chiều; 3. có mẫu hình mua *đã kiểm định có lợi thế* xuất hiện trong 3 phiên gần nhất; 4. xác suất chạm MT1 trước cắt lỗ ≥ ngưỡng (mặc định tự động = điểm hoà vốn + 10 điểm %: NH 50%, TH/DH 43%); 5. không có cảnh báo bán/phân phối đã kiểm định; 6. VN-Index < 6 phiên phân phối/25 phiên; 7. chính mã đó không phản ứng xấu với mẫu hình.

Thiếu điều kiện → "MUA – CHỜ ĐỦ ĐIỀU KIỆN" / "TÍN HIỆU SỚM – THEO DÕI"; có cảnh báo → "CẢNH BÁO PHÂN PHỐI" / "BÁN – TÍN HIỆU XẤU". Cổng được dùng ở: bảng quyết định (khung *Khuyến nghị cuối*), danh mục đề xuất (cột *XS thắng*, quy tắc mới), Robot (vào lệnh phải qua cổng; mã đang giữ có cảnh báo phân phối → tự siết cắt lỗ về giá đóng cửa − 1 ATR), cảnh báo thời gian thực ("★ MUA – XÁC SUẤT CAO", cảnh báo phân phối cho mã đang giữ). Trên biểu đồ bật chip robot **Mẫu hình chuyên gia** để thấy các điểm này. Ngưỡng chỉnh ở cuối khung kiểm định (`data-hc`), lưu trong cấu hình.

Giới hạn trung thực: các quy tắc là cách hiểu phổ biến, không phải công thức chính thức của tác giả; một mẫu hình hiệu quả ở Mỹ có thể không hiệu quả ở VN — vì vậy app *đo lại trên dữ liệu VN* và tự loại cái không có lợi thế. Ngưỡng khắt khe nghĩa là có thể nhiều ngày **không có mã nào đạt** — đó là chủ ý. Xác suất là tần suất quá khứ, không bảo đảm tương lai.

## 2i. Cơ bản doanh nghiệp & bộ lọc của các chuyên gia (`js/fundamentals.js`)

**Xem ở đâu:** điện thoại → bấm vào mã → thẻ **Cơ bản** ngay dưới giá (P/E so với trung bình 5 năm, P/B, ROE, vốn hoá, LN quý, LN 3 năm, nợ vay hoặc nợ xấu, cổ tức, điểm A–D, kết quả từng bộ lọc) → **Chi tiết** (giới thiệu doanh nghiệp, biểu đồ lợi nhuận & doanh thu 12 quý, đầy đủ chỉ số, từng tiêu chí ✓/✗). Máy tính: tab **Cơ bản & chuyên gia**.

**Số liệu:** chỉ số tài chính VNDirect — báo cáo quý gần nhất, 1–3 quý trước, cùng kỳ năm trước, 2 năm trước, và định giá phiên gần nhất. Lưu tạm trên máy 12 giờ.

**7 bộ lọc** (ngưỡng ở bảng `RULES` đầu file; ★ = bắt buộc; một bộ "đạt" khi đủ ★ và ≥ 70% tiêu chí):
| Bộ lọc | Chuyên gia (nguồn) | Tiêu chí chính | Dùng cho |
|---|---|---|---|
| CAN SLIM | William O'Neil — *How to Make Money in Stocks* | ★ LN quý +≥ 25%, ★ LN +≥ 25%/năm trong 3 năm; tăng tốc, doanh thu, ROE ≥ 17%, gần đỉnh 52 tuần, cầu > cung, mạnh hơn VN-Index, có tổ chức/nước ngoài, thị trường thuận | **Trung hạn** |
| Mẫu xu hướng | Mark Minervini — *Trade Like a Stock Market Wizard* | 8 điều kiện MA50/150/200, cách đáy ≥ 30%, cách đỉnh ≤ 25%, RS | tham khảo TH |
| Doanh nghiệp tốt, giá hợp lý | Warren Buffett (theo R. Hagstrom) | ★ ROE ≥ 15% liên tục 3 năm, ★ LN đều; nợ vay/VCSH ≤ 0,5, biên lãi ròng ≥ 10%, dòng tiền dương, P/E ≤ trung bình 5 năm (ngân hàng: nợ xấu ≤ 2%, bao phủ ≥ 100%, P/B ≤ TB 5 năm) | **Dài hạn** |
| Nhà đầu tư phòng thủ | Benjamin Graham — *The Intelligent Investor*, ch.14 | quy mô, hệ số thanh toán ≥ 2, có lãi liên tục, trả cổ tức đều, ★ P/E ≤ 15, ★ P/E×P/B ≤ 22,5 | DH (giá hợp lý) |
| PEG | Peter Lynch — *One Up on Wall Street* | ★ P/E ÷ (tăng trưởng + cổ tức) ≤ 1, tăng trưởng 15–50%, ít nợ | DH (giá hợp lý) |
| Công thức kỳ diệu | Joel Greenblatt — *The Little Book That Beats the Market* | ★ ROIC ≥ 15%, ★ lợi suất LN ≥ 8% (xấp xỉ; không áp dụng cho tài chính) | DH (giá hợp lý) |
| F-score | Joseph Piotroski (2000) | 9 dấu hiệu tài chính cải thiện (xấp xỉ từ chỉ số); ≥ 6/9 | DH |

**Kết hợp với điểm mua kỹ thuật:** Trung hạn chỉ được "MUA – XÁC SUẤT CAO" khi **CAN SLIM đạt**; Dài hạn khi **Buffett đạt + ít nhất 1 trong Graham/Lynch/Greenblatt đạt + F-score ≥ 6/9** — rồi vẫn phải qua đủ các điều kiện kỹ thuật của cổng (mục 2h). Áp dụng cho bảng quyết định, danh mục đề xuất (cột *Cơ bản*), Robot (chỉ với số liệu hiện tại cho các phiên gần đây, không áp ngược về quá khứ) và cảnh báo. Tắt/bật ở Rà soát → *Cổng "MUA – XÁC SUẤT CAO"*.

**Điều chỉnh cho Việt Nam:** đo tăng trưởng bằng **lợi nhuận ròng** thay EPS (cổ phiếu thưởng làm EPS chưa điều chỉnh bị méo — vd. FPT quý III/2026 LN ròng tăng ~12% nhưng EPS quý chỉ ~1%); ngân hàng dùng nợ xấu, bao phủ nợ xấu thay nợ vay/biên gộp/dòng tiền; Graham yêu cầu 10–20 năm lịch sử, ở đây chỉ có 3 năm. Tăng trưởng bình quân 3 năm của nguồn dữ liệu có thể rất cao khi năm gốc thấp (vd. HPG) — bộ Lynch coi > 50%/năm là đột biến, khó bền.

## 3. Cấu trúc thư mục

```
Stock Lab/
├── index.html            Giao diện máy tính
├── mobile.html           ⭐ Giao diện điện thoại
├── manifest.json, icons/ Biểu tượng để "Thêm vào màn hình chính"
├── css/style.css         Màu sắc & bố cục chung (biến màu ở đầu file)
├── css/mobile.css        Bố cục riêng điện thoại
├── js/
│   ├── config.js         ⭐ CẤU HÌNH: tên, mã mặc định, danh mục, màu, chỉ báo bật sẵn
│   ├── utils.js          Định dạng số kiểu VN, lưu trữ, hộp thoại, biểu tượng
│   ├── sync.js           Đồng bộ dữ liệu máy tính ↔ điện thoại qua server.py
│   ├── data.js           Lấy dữ liệu (API VNDirect) + dữ liệu mẫu khi mất mạng
│   ├── market.js         Bộ đệm giá dùng chung, lịch phiên, T+2, bước giá, trần/sàn
│   ├── indicators.js     Công thức chỉ báo (SMA, RSI, MACD, Ichimoku, MCDX…)
│   ├── registry.js       Danh mục chỉ báo: cách vẽ lên biểu đồ ← thêm chỉ báo ở đây
│   ├── signals.js        Robot tín hiệu mua/bán ← thêm/sửa robot ở đây
│   ├── agents.js         ⭐ HỘI ĐỒNG AGENT: 9 agent, đồng thuận 3 kỳ hạn, kế hoạch, tỷ trọng, kiểm định
│   ├── setups.js         ⭐ 21 mẫu hình chuyên gia, kiểm định trên dữ liệu VN, cổng "MUA – XÁC SUẤT CAO"
│   ├── fundamentals.js   ⭐ Cơ bản doanh nghiệp + 7 bộ lọc chuyên gia (CAN SLIM, Buffett, Graham, Lynch, Greenblatt, Piotroski, Minervini)
│   ├── optimizer.js      Rà soát & tối ưu (trong mẫu / ngoài mẫu)
│   ├── journal.js        Sổ khuyến nghị thực tế
│   ├── screener.js       ⭐ Danh mục đề xuất mua + bảng quy tắc RULES
│   ├── paper.js          ⭐ Tài khoản ảo: khớp lệnh, T+2, phí thuế, Robot tự động
│   ├── notify.js         Cảnh báo thời gian thực, nhắc giờ phiên, thông báo đẩy
│   ├── chart.js          Quản lý biểu đồ, đồng bộ các khung, chú giải
│   ├── drawings.js       Công cụ vẽ
│   ├── board.js          Bảng giá danh mục kiểu bảng điện (máy tính + điện thoại)
│   ├── mtf.js            Đa khung thời gian (tuần · ngày · 60 phút) + tin tức & sự kiện theo mã
│   ├── panels.js         Phần "Phân tích mã" + hàm phân tích (Analysis)
│   ├── sidebar.js        Thanh bên phải
│   ├── decision.js       Giao diện quyết định: dải tóm tắt, bảng quyết định, cảnh báo
│   ├── review.js         Giao diện Rà soát & Tối ưu + Sổ khuyến nghị
│   ├── paperui.js        Giao diện tài khoản ảo, đặt lệnh, so sánh
│   ├── app.js            Điều phối giao diện máy tính
│   └── mobile.js         Điều phối giao diện điện thoại
├── vendor/               Thư viện TradingView Lightweight Charts 4.2.1 (đã tải sẵn)
├── sw.js                 Service worker: cài như app, mở nhanh, thông báo trên iPhone
├── netlify.toml, netlify/ Cấu hình + hàm trung chuyển dữ liệu khi đăng lên Netlify
├── server.py             Máy chủ cục bộ: trung chuyển API, đồng bộ, gửi thông báo đẩy (thư viện chuẩn)
├── du_lieu/              (tự tạo khi chạy server.py) dong_bo.json, thong_bao.json — nên sao lưu
├── Chay ung dung Mac.command / Chay ung dung Windows.bat
├── Chay tren dien thoai Mac.command / Chay tren dien thoai Windows.bat
└── README.md
```

Thứ tự nạp file là quan trọng — `index.html`: `config → utils → sync → data → market → indicators → signals → agents → setups → fundamentals → optimizer → journal → screener → paper → notify → registry → drawings → chart → board → mtf → panels → sidebar → decision → review → paperui → app`; `mobile.html`: `config → utils → sync → data → market → indicators → signals → agents → setups → fundamentals → optimizer → journal → screener → paper → notify → registry → drawings → chart → decision → board → mtf → panels → review → paperui → mobile` (không có `sidebar`, `app`).

## 4. Tuỳ biến thường gặp

Mọi thay đổi: sửa file bằng trình soạn thảo (VS Code, TextEdit ở chế độ văn bản thuần…), lưu lại rồi **tải lại trang** (Cmd+R / F5).

| Muốn | Sửa ở đâu |
|---|---|
| Đổi tên ứng dụng, khẩu hiệu | `js/config.js` → `appName`, `appBadge`, `tagline` |
| Đổi mã mở sẵn, danh mục theo dõi mặc định | `js/config.js` → `defaultSymbol`, `watchlist` |
| Đổi chỉ số chạy trên băng giá | `js/config.js` → `tapeIndices` |
| Chỉ báo / robot bật sẵn lần đầu | `js/config.js` → `defaultIndicators`, `defaultSignals` |
| Đổi màu tăng/giảm | `js/config.js` → `colors` **và** `css/style.css` → `--up`, `--down` |
| Đổi màu nền, chữ, viền | `css/style.css` → khối `:root` (tối) và `[data-theme="light"]` (sáng) |
| Tần suất tự cập nhật giá | `js/config.js` → `refreshSeconds` |
| Đổi tiêu chí chấm điểm "Khuyến nghị kỹ thuật" | `js/panels.js` → hàm `A.score` |
| Đổi trọng số / ngưỡng của Hội đồng Agent | `js/agents.js` → phần `CẤU HÌNH` (HORIZONS, ACTIONS) |
| Sửa/thêm mẫu hình chuyên gia, đổi luật đo thắng/thua | `js/setups.js` → mảng `LIST` (mỗi mẫu một hàm `f`), `HZ`, `CFG_DEF` |
| Đổi ngưỡng bộ lọc cơ bản (CAN SLIM, Buffett, Graham…) | `js/fundamentals.js` → bảng `RULES`; cách kết hợp TH/DH ở cuối hàm `evaluate` |
| Thêm một agent mới | `js/agents.js` → thêm 1 mục vào mảng `AGENTS`, rồi thêm id của nó vào `weights` của kỳ hạn muốn dùng |
| Bố cục mẫu (Lướt sóng / Trung hạn / Dài hạn) | `js/app.js` → hằng `PRESETS` |
| Đổi điều kiện mô hình giá | `js/panels.js` → hàm `A.patterns` |

> Cấu hình bạn chỉnh trong ứng dụng (chỉ báo, danh mục, nét vẽ, ghi chú) được lưu trong trình duyệt. Muốn quay về mặc định của `config.js`: mở menu **fx → Khôi phục mặc định**, hoặc xoá dữ liệu trang web của trình duyệt.

### 4.1. Thêm một chỉ báo mới (ví dụ CCI)

**Bước 1** — thêm công thức vào cuối `js/indicators.js` (trước dòng `window.TA = TA;`):

```js
  TA.cci = (h, l, c, n = 20) => {
    const tp = c.map((x, i) => (h[i] + l[i] + x) / 3);
    const ma = TA.sma(tp, n);
    return tp.map((x, i) => {
      if (ma[i] == null) return null;
      let md = 0; for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - ma[i]);
      md /= n; return md ? (x - ma[i]) / (0.015 * md) : 0;
    });
  };
```

**Bước 2** — khai báo cách vẽ trong mảng `LIST` của `js/registry.js`:

```js
    {
      id: 'cci', short: 'CCI', cat: 'osc', place: 'pane', height: 100, format: 'num',
      name: 'CCI — Chỉ số kênh hàng hoá (20)',
      desc: 'Đo độ lệch của giá so với trung bình; trên +100 là mạnh, dưới −100 là yếu.',
      defaults: { n: 20 },
      schema: [{ k: 'n', label: 'Kỳ' }],
      title: (p) => `CCI (${p.n})`,
      compute: (ctx, p) => ({
        series: [line('c', TA.cci(ctx.h, ctx.l, ctx.c, +p.n), '#f472b6', { label: 'CCI' })],
        lines: [{ price: 100, color: 'rgba(239,68,68,.5)', style: 2 }, { price: -100, color: 'rgba(16,185,129,.5)', style: 2 }],
      }),
    },
```

Tải lại trang → CCI xuất hiện trong menu **fx** (nhóm Dao động).

Giải thích các trường: `place: 'overlay'` vẽ đè lên nến, `'pane'` tạo khung riêng; `ctx` chứa các mảng `o, h, l, c, v` (mở, cao, thấp, đóng, khối lượng) và `bars`; mỗi `series` có `kind: 'line' | 'hist' | 'area'`, có thể thêm `colors` (màu từng điểm).

### 4.2. Thêm một robot tín hiệu (ví dụ RSI 30/70)

Thêm vào mảng `STRATEGIES` trong `js/signals.js`:

```js
    {
      id: 'rsirev', name: 'Robot RSI đảo chiều', short: 'RSI', button: 'RSI 30/70',
      desc: 'RSI cắt lên 30 → MUA; RSI cắt xuống 70 → BÁN.',
      params: { n: 14, lo: 30, hi: 70 },
      schema: [{ k: 'n', label: 'Kỳ RSI' }, { k: 'lo', label: 'Ngưỡng mua' }, { k: 'hi', label: 'Ngưỡng bán' }],
      run(bars, p) {
        const r = TA.rsi(bars.map((b) => b.close), p.n);
        return stateMachine(bars.length,
          (i) => r[i - 1] != null && r[i - 1] < p.lo && r[i] >= p.lo,
          (i) => r[i - 1] != null && r[i - 1] > p.hi && r[i] <= p.hi,
          'MUA RSI', 'BÁN RSI');
      },
    },
```

Nút mới tự xuất hiện trên hàng robot. Muốn robot có trong bảng kiểm định và bộ lọc, thêm `'rsirev'` vào danh sách `['tplus', 'robot1', 'robot2']` trong `js/panels.js`.

### 4.3. Đổi nguồn dữ liệu

Toàn bộ lệnh gọi mạng nằm trong `js/data.js`. Chỉ cần các hàm trả về đúng dạng:

- `candles(symbol, res)` → `[{ time, open, high, low, close, volume }]` (giá theo đồng, `time` là giây Unix; nến trong ngày đã cộng 7 giờ để hiển thị giờ Việt Nam)
- `quote(symbol)` → `{ ref, ceil, floor, open, high, low, close, change, pct, volume, value, date, time }`
- `foreign`, `ratios`, `ratioHistory`, `events`, `search`… xem chú thích trong file.

Nếu nguồn mới chặn gọi từ trình duyệt (lỗi CORS), thêm tên máy chủ vào `ALLOWED_HOSTS` trong `server.py` và chạy bằng cách B/C.

### 4.4. Thêm một trang mới (vd: Bảng giá toàn thị trường)

Menu bên trái (trong `index.html`, khối `<nav class="drawer-panel">`) đã có sẵn mục "sắp có". Gợi ý cách làm: tạo `js/board.js` với một lớp vẽ bảng vào một thẻ `<section>` mới trong `index.html`, lấy giá bằng `DataAPI.quotes([...])`, rồi gắn mục menu với `App.go()` trong `js/app.js`.

## 5. Dữ liệu & lưu trữ

- Giá, khối ngoại, P/E, P/B, sự kiện quyền lấy từ **API công khai của VNDirect** (`dchart-api.vndirect.com.vn`, `api-finfo.vndirect.com.vn`). Đây không phải API chính thức có cam kết; có thể trễ hoặc thay đổi bất cứ lúc nào. Nến 1 phút chỉ có khoảng vài phiên gần nhất.
- Cấu hình, danh mục, nét vẽ và ghi chú lưu trong `localStorage` của trình duyệt (mỗi trình duyệt/máy riêng). Dùng **Xuất dữ liệu → Sao lưu cấu hình (JSON)** để chuyển sang máy khác, rồi **Nhập cấu hình** ở máy mới.
- Nếu mở bằng `index.html` và bằng `http://localhost:8000`, trình duyệt coi là hai nơi khác nhau nên cấu hình **không dùng chung**.
- Khi chạy qua `server.py`, dữ liệu quan trọng (tài khoản ảo, sổ khuyến nghị, tối ưu, danh mục, cảnh báo) còn được lưu ở `du_lieu/dong_bo.json` để dùng chung với điện thoại. Sao lưu thư mục `du_lieu/` cùng file cấu hình JSON. Điện thoại cũng có **Xuất / Nhập cấu hình** trong Thêm → Cài đặt.

## 6. Khắc phục sự cố

- **Sửa JS/CSS rồi đăng lên mạng (GitHub Pages) mà điện thoại vẫn chạy bản cũ**: trình duyệt giữ file cũ tới 10 phút. Mỗi lần sửa, đổi số phiên bản `?v=...` ở các thẻ `<script>`/`<link>` trong `index.html` và `mobile.html` (vd `?v=20261215b` → `?v=20261216a`) để máy tải bản mới ngay.

| Hiện tượng | Cách xử lý |
|---|---|
| Nhãn vàng **DỮ LIỆU MẪU** | Kiểm tra Internet; thử cách B/C (chạy `server.py`); thử trình duyệt Chrome |
| Trang trắng | Mở Công cụ nhà phát triển (Cmd+Option+I / F12) → tab Console để xem lỗi; kiểm tra đủ thư mục `vendor/`, `js/`, `css/` |
| `Cổng 8000 đang bận` | Chạy `python3 server.py 8080` rồi mở `http://localhost:8080` |
| Sai lệch sau khi sửa code | Xem Console; hoàn tác thay đổi gần nhất; nhớ giữ dấu phẩy giữa các mục trong mảng |
| Muốn xoá sạch cấu hình | Console → `localStorage.clear()` rồi tải lại trang; nếu dùng server.py thì xoá thêm `du_lieu/dong_bo.json` |
| Điện thoại không mở được địa chỉ `http://192.168…:8000/mobile.html` | Hai máy phải cùng Wi-Fi; khi máy tính hỏi cho phép kết nối đến thì chọn Cho phép (macOS: Cài đặt → Mạng → Tường lửa); một số Wi-Fi công cộng/khách chặn các máy nói chuyện với nhau |
| Không nhận thông báo đẩy | Tab Cảnh báo → **Gửi thử**; kiểm tra token/chat ID (Telegram) hoặc tên kênh (ntfy); máy tính phải đang mở Stock Lab qua server.py và bật "gửi đẩy" |
| iPhone không hiện thông báo hệ thống | Thêm ứng dụng vào màn hình chính (iOS 16.4+), mở từ biểu tượng đó rồi bật thông báo; hoặc dùng Telegram/ntfy |
| Robot không giao dịch | Robot chỉ chạy khi ứng dụng mở và có dữ liệu thật (không chạy với dữ liệu mẫu); bấm **Chạy Robot ngay** |

## 7. Giấy phép & ghi công

- Biểu đồ dùng **TradingView Lightweight Charts™** (giấy phép Apache 2.0) — giữ logo TradingView trên khung giá chính và liên kết ở chân trang theo yêu cầu ghi công của thư viện.
- Tên "Stock Lab", logo và các công thức robot là của riêng ứng dụng này; ứng dụng không liên kết với bất kỳ công ty chứng khoán hay nền tảng phân tích nào.


## Cảnh báo khi đóng ứng dụng (GitHub Actions + ntfy)

Máy chủ lịch miễn phí của GitHub chạy `tools/canh_bao.py` mỗi 15 phút trong giờ giao dịch (thứ 2–6) và gửi tin về điện thoại qua ứng dụng ntfy: Robot T+ vừa cho MUA/BÁN, chạm mức cắt lỗ/mục tiêu, mã tăng/giảm mạnh, VN-Index giảm mạnh. Mỗi cảnh báo gửi 1 lần/ngày.

Cài đặt 1 lần:
1. Cài ứng dụng **ntfy** trên điện thoại, bấm + và đăng ký một tên kênh khó đoán (ví dụ `stocklab-` + một chuỗi ngẫu nhiên). Ai biết tên kênh đều đọc được tin, nên đừng dùng tên dễ đoán.
2. Trên GitHub: kho Stocklab → Settings → Secrets and variables → Actions → New repository secret, tên `NTFY_TOPIC`, giá trị là tên kênh ở bước 1.
3. Sửa danh sách mã và mức giá trong `canh-bao.json` (không ghi số lượng cổ phiếu hay khoản vay, kho đang công khai). Có thể chạy thử ở tab Actions → canh-bao → Run workflow.

Lưu ý: GitHub có thể chạy lịch trễ vài phút và tự tắt lịch nếu kho không có thay đổi trong 60 ngày (vào tab Actions bật lại).
