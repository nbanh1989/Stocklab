/* =====================================================================
 * CẤU HÌNH ỨNG DỤNG  —  sửa file này trước tiên khi muốn tùy biến
 * ---------------------------------------------------------------------
 * Mọi giá trị ở đây đều có thể đổi mà không cần đụng vào phần còn lại.
 * Sau khi sửa: lưu file rồi tải lại trang (Cmd+R / F5).
 * ===================================================================== */
window.APP_CONFIG = {
  // Tên & khẩu hiệu hiển thị trên thanh tiêu đề
  appName: 'Stock Lab',
  appBadge: 'VN',
  tagline: 'Phân tích kỹ thuật cổ phiếu Việt Nam',

  // Mã mở sẵn khi chạy lần đầu
  defaultSymbol: 'HPG',

  // Các chỉ số chạy trên băng giá phía trên cùng
  tapeIndices: [
    { symbol: 'VNINDEX', label: 'VN-INDEX' },
    { symbol: 'VN30', label: 'VN30' },
    { symbol: 'HNX', label: 'HNX-INDEX' },
    { symbol: 'HNX30', label: 'HNX30' },
    { symbol: 'UPCOM', label: 'UPCOM' },
  ],

  // Danh mục theo dõi mặc định (người dùng sửa được trong ứng dụng)
  watchlist: ['HPG', 'FPT', 'SSI', 'VNM', 'MWG', 'VCB', 'TCB', 'HCM', 'GEX', 'PDR'],

  // Rổ cổ phiếu dùng cho "Bộ lọc tín hiệu" khi chọn VN30 không tải được danh sách
  vn30Fallback: ['ACB', 'BCM', 'BID', 'BVH', 'CTG', 'FPT', 'GAS', 'GVR', 'HDB', 'HPG',
    'LPB', 'MBB', 'MSN', 'MWG', 'PLX', 'SAB', 'SHB', 'SSB', 'SSI', 'STB',
    'TCB', 'TPB', 'VCB', 'VHM', 'VIB', 'VIC', 'VJC', 'VNM', 'VPB', 'VRE'],

  // Tự động cập nhật giá trong giờ giao dịch (giây)
  refreshSeconds: 20,

  // Nguồn dữ liệu (API công khai của VNDirect). Đổi tại đây nếu nguồn thay đổi.
  api: {
    dchart: 'https://dchart-api.vndirect.com.vn/dchart',
    finfo: 'https://api-finfo.vndirect.com.vn/v4',
    // nguồn nến dự phòng khi VNDirect lỗi (tự chuyển, ghi rõ nguồn trên màn hình)
    dnse: 'https://services.entrade.com.vn/chart-api/v2/ohlcs',
  },
  // 'auto'  : gọi thẳng API, lỗi thì thử qua proxy (khi chạy bằng server.py)
  // 'always': luôn đi qua proxy của server.py
  // 'never' : không bao giờ dùng proxy
  proxyMode: 'auto',
  // Không kết nối được dữ liệu thật thì dùng dữ liệu mẫu để vẫn xem được giao diện
  allowDemoData: true,

  // Mã chỉ số (giá không nhân 1000)
  indexSymbols: ['VNINDEX', 'VN30', 'HNX', 'HNX30', 'UPCOM', 'VN100', 'VNMID', 'VNSML', 'VNALL', 'VNXALL'],

  // Màu sắc chung (biểu đồ dùng các màu này)
  colors: {
    up: '#00c060',
    down: '#ef4444',
    ref: '#f59e0b',
    ceil: '#c026d3',
    floor: '#06b6d4',
    accent: '#0891b2',
    gold: '#f59e0b',
  },

  // Bảng màu gợi ý cho các đường MA thêm mới
  maPalette: ['#f59e0b', '#38bdf8', '#c084fc', '#f472b6', '#a3e635', '#fb923c', '#22d3ee', '#e879f9'],

  // Chỉ báo bật sẵn lần đầu (id lấy trong js/registry.js)
  defaultIndicators: [
    { id: 'ma', params: { lines: [
      { type: 'SMA', period: 20, color: '#f59e0b' },
      { type: 'SMA', period: 50, color: '#38bdf8' },
      { type: 'SMA', period: 200, color: '#c084fc' },
    ] } },
    { id: 'vol' },
    { id: 'consensus' },
    { id: 'mcdx' },
    { id: 'macd' },
    { id: 'rsi' },
  ],
  // Tín hiệu robot bật sẵn (id lấy trong js/signals.js)
  defaultSignals: ['tplus'],
};
