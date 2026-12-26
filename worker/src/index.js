/**
 * ============================================================
 * PHẦN MỀM QUẢN LÝ BÁN HÀNG - SỬA CHỮA - GIA CÔNG (bản Cloudflare)
 * Công ty TNHH Dịch vụ Công nghệ Phương Linh - MST: 0317838601
 * Stack: Cloudflare Workers + D1 (SQLite). Giao diện: GitHub Pages (index.html).
 * Thay thế hoàn toàn Code.gs + Google Sheet (bản GAS cũ đổi tên thành indexGAS.html).
 * ============================================================
 *
 * NGUYÊN TẮC THIẾT KẾ (đọc trước khi sửa):
 * 1. TÊN BẢNG / TÊN CỘT GIỮ Y HỆT TÊN SHEET / TÊN CỘT CỦA BẢN GAS (HangHoa, XuatBan, TongTien, DaThu...)
 *    -> giao diện nhận đúng dữ liệu như cũ, công cụ chuyển dữ liệu khớp 1-1, xuất Excel ra đúng tên sheet cũ.
 * 2. TÊN ACTION GIỮ NGUYÊN 61 action của Code.gs, dạng trả về giữ nguyên { success, data, error }.
 * 3. MỖI LẦN LƯU/XOÁ PHIẾU = 1 GIAO DỊCH (env.DB.batch): hoặc ghi đủ đầu phiếu + chi tiết + tồn kho,
 *    hoặc không ghi gì. Bản GAS ghi 3-4 chỗ rời rạc, lỗi giữa chừng là lệch kho/quỹ.
 * 4. TỒN KHO KHÔNG BAO GIỜ CỘNG/TRỪ TAY. Mỗi dòng chi tiết phiếu lưu sẵn HeSoQuyDoi + SoLuongQuyDoi
 *    (số lượng đã quy về đơn vị chính, VD 1 Cuộn -> 300 Mét) NGAY LÚC GHI. Cột HangHoa.TonKho chỉ là
 *    bản tính sẵn, luôn được TÍNH LẠI từ sổ (tổng SoLuongQuyDoi của mọi phiếu) cho đúng các mặt hàng
 *    bị ảnh hưởng, trong cùng giao dịch. -> hết hẳn loại lỗi "quên quy đổi" (tinhLaiTonKho, xoá phiếu
 *    hoàn kho sai, giá vốn báo cáo sai khi bán theo Cuộn) của bản GAS.
 * 5. GIAO DỊCH SEPAY LƯU MÃ GIAO DỊCH VỚI KHOÁ CHÍNH (UNIQUE) -> SePay gửi lại lần 2 bị chặn, không ghi thu 2 lần.
 * 6. GÓI FREE: tối đa 50 lệnh D1/request, 10ms CPU/request, 100 tham số/câu SQL. Mọi hàm ở đây giữ số
 *    lệnh ít (dùng json_each(?1) thay vì IN (?,?,?...), gộp nhiều dòng/câu INSERT), không tải cả bảng
 *    về lặp trong JS khi SQL làm được.
 */

const MST_CONG_TY = '0317838601';
const PBKDF2_VONG = 50000; // 100.000 vòng mất ~15ms CPU, vượt 10ms của gói Free -> dùng 50.000 (~7ms). Số vòng lưu trong chuỗi băm, nâng sau được.
const SO_LAN_SAI_TOI_DA = 5;
const PHUT_KHOA_KHI_SAI = 10;

const ROLES = { ADMIN: 'Admin', BANHANG: 'BanHang', KYTHUAT: 'KyThuat', KETOAN: 'KeToan' };

const ADMIN_ONLY_ACTIONS = new Set([
  'getNguoiDungList', 'saveNguoiDung', 'deleteNguoiDung', 'khoaMoNguoiDung',
  'deleteHangHoa', 'deleteNhaCungCap', 'deleteKhachHang',
  'xoaPhieuNhap', 'xoaPhieuXuat', 'xoaPhieuSuaChua', 'xoaPhieuGiaCong',
  'suaPhieuNhap', 'suaPhieuXuat', 'suaPhieuSuaChua', 'suaPhieuGiaCong',
  'xoaThuChi', 'huyThanhToan', 'capNhatSoDuDauKy', 'getCauHinhThanhToan', 'capNhatCauHinhThanhToan',
  'exportTable', 'apDungDonViDongCu',
  'capNhatThongTinCongTy', 'xoaBaoGia', 'saveKiemKe', 'xoaKiemKe',
  'xoaTraHang', 'khoaSo', 'moKhoaSo', 'huyCanTru', 'capNhatCauHinhCongNo'
]);

// ===== QUYỀN THEO VAI TRÒ (một bảng duy nhất). Admin làm được mọi việc; lệnh không có trong bảng thì chỉ Admin. =====
const TAT_CA = [ROLES.BANHANG, ROLES.KYTHUAT, ROLES.KETOAN], KT = [ROLES.KETOAN], KT_BH = [ROLES.KETOAN, ROLES.BANHANG];
const QUYEN = {};
[
  [TAT_CA, ['logout', 'pingPhien', 'doiMatKhau', 'getDashboard', 'getInitData', 'getHangHoaList', 'getKhachHangList', 'getNhaCungCapList', 'saveKhachHang',
    'getSuaChuaList', 'getSuaChuaDetail', 'saveSuaChua', 'capNhatTrangThaiSuaChua', 'getGiaCongList', 'getGiaCongDetail', 'saveGiaCong', 'capNhatTrangThaiGiaCong',
    'getBaoCaoTonKho', 'getTheKho', 'getThongTinNganHang', 'getThongTinCongTy', 'getCauHinhCongNo', 'getKhoaSo', 'traBaoHanh']],
  // Bán hàng: báo giá, bán, hoá đơn, thu tiền khách, khách trả hàng, danh mục hàng.
  [KT_BH, ['saveHangHoa', 'getXuatBanList', 'getXuatBanDetail', 'saveXuatBan', 'capNhatHoaDonXuatBan', 'capNhatDaThuKH', 'capNhatHoaDonSuaChua', 'capNhatDaThuSuaChua',
    'capNhatHoaDonGiaCong', 'capNhatThanhToanGiaCong', 'getBaoGiaList', 'getBaoGiaDetail', 'saveBaoGia', 'capNhatTrangThaiBaoGia',
    'getTraHangList', 'getTraHangDetail', 'timPhieuDeTra', 'getPhieuDeTra', 'saveTraHang', 'capNhatHoaDonTraHang',
    'getCongNo', 'getCongNoTheoDoiTac', 'getDoiTuongCongNo', 'getDoiChieuCongNo', 'getTuoiNo', 'getThongTinNo', 'saveThanhToan', 'getLichSuThanhToan']],
  // Kế toán: mua hàng, sổ quỹ, báo cáo, nhập hoá đơn, hoàn tiền.
  [KT, ['saveNhaCungCap', 'getNhapKhoList', 'getNhapKhoDetail', 'saveNhapKho', 'capNhatDaTraNCC', 'bulkCapNhatHoaDon', 'importLichSuTuBangKe', 'importChiTietBKMVBR',
    'getBaoCaoDoanhThu', 'getSoSanhThangHienTai', 'getNhapXuatTon', 'getSoQuyList', 'saveThuChi', 'getSoQuyKy', 'getSoDuQuy', 'getKiemKeList', 'getKiemKeDetail',
    'hoanTienTraHang', 'chuyenDuVaoUngTruoc', 'hoanUngTruoc', 'capNhatHanThanhToan', 'soatKhoaSo', 'kiemLaiKyKhoa']]
].forEach(([vai, ds]) => ds.forEach(a => { QUYEN[a] = vai; }));
const laKeToan = user => user.VaiTro === ROLES.ADMIN || user.VaiTro === ROLES.KETOAN;
// Phần liên quan tiền trả nhà cung cấp của các lệnh dùng chung: chỉ Admin, Kế toán.
async function kiemQuyen(env, user, params) {
  const action = params.action;
  if (user.VaiTro === ROLES.ADMIN) return;
  if (ADMIN_ONLY_ACTIONS.has(action) || !(QUYEN[action] || []).includes(user.VaiTro)) throw loi('KHONG_CO_QUYEN');
  if (user.VaiTro === ROLES.KETOAN) return;
  const d = params.data || {};
  if (action === 'saveKhachHang' && params.data) { delete params.data.SoNgayNo; delete params.data.HanMucNo; } // hạn mức nợ do kế toán đặt
  let ncc = (['getDoiTuongCongNo', 'getDoiChieuCongNo', 'getTuoiNo', 'getThongTinNo'].includes(action) && params.loaiDT !== 'KH')
    || (action === 'saveThanhToan' && d.loaiDT !== 'KH')
    || (action === 'getLichSuThanhToan' && params.bang === 'NhapKho')
    || (action === 'capNhatThanhToanGiaCong' && params.loaiTien !== 'DaThu')
    || (action === 'saveTraHang' && d.Loai !== 'TraBan')
    || (['timPhieuDeTra', 'getPhieuDeTra'].includes(action) && params.loai !== 'TraBan');
  if (!ncc && ['getTraHangDetail', 'capNhatHoaDonTraHang'].includes(action)) ncc = !!(await first(env, `SELECT 1 FROM "TraHang" WHERE "IDPhieu" = ?1 AND "Loai" <> 'TraBan'`, params.idPhieu));
  if (ncc) throw loi('KHONG_CO_QUYEN');
}
// Bỏ phần vai trò không được xem khỏi dữ liệu trả về.
function locTheoVaiTro(user, action, kq) {
  if (laKeToan(user)) return kq;
  const bh = user.VaiTro === ROLES.BANHANG;
  if (action === 'getCongNo') return { ...kq, phaiTra: [], nccHoan: [], ungTruocNCC: [] };
  if (action === 'getCongNoTheoDoiTac') return { ...kq, phaiTraTheoNCC: [] };
  if (action === 'getTraHangList') return kq.filter(x => x.Loai === 'TraBan');
  if (action === 'getInitData') return { ...kq, nhapKhoList: [], xuatBanList: bh ? kq.xuatBanList : [] };
  if (action === 'getDashboard') {
    const chung = { gioiHan: user.VaiTro, soLuongHangHoa: kq.soLuongHangHoa, soLuongDichVu: kq.soLuongDichVu, hangSapHet: kq.hangSapHet,
      suaChuaDangXuLy: kq.suaChuaDangXuLy, giaCongDangXuLy: kq.giaCongDangXuLy };
    if (!bh) return chung;
    return { ...chung, congNoPhaiThu: kq.congNoPhaiThu, soHoaDonChuaXuat: kq.soHoaDonChuaXuat, tienChuaXuatHD: kq.tienChuaXuatHD,
      soPhieuXuatThangNay: kq.soPhieuXuatThangNay, noQuaHan: kq.noQuaHan, baoGiaCho: kq.baoGiaCho };
  }
  return kq;
}

// ===== NHẬT KÝ KHI XOÁ: chụp lại nội dung sắp xoá để còn biết đã mất gì =====
const XOA_PHIEU = { xoaPhieuNhap: ['NhapKho', 'NhapKhoCT'], xoaPhieuXuat: ['XuatBan', 'XuatBanCT'], xoaPhieuSuaChua: ['SuaChua', 'SuaChuaCT'],
  xoaPhieuGiaCong: ['GiaCong', 'GiaCongCT'], xoaBaoGia: ['BaoGia', 'BaoGiaCT'], xoaKiemKe: ['KiemKe', 'KiemKeCT'], xoaTraHang: ['TraHang', 'TraHangCT'] };
const XOA_DONG = { deleteHangHoa: ['HangHoa', 'MaHH', 'maHH'], deleteNhaCungCap: ['NhaCungCap', 'MaNCC', 'maNCC'], deleteKhachHang: ['KhachHang', 'MaKH', 'maKH'],
  deleteNguoiDung: ['NguoiDung', 'MaNV', 'maNV'], xoaThuChi: ['SoQuy', 'IDPhieu', 'idPhieu'], huyCanTru: ['CanTru', 'IDCanTru', 'id'] };
const KHONG_GHI_NHAT_KY = new Set(['MatKhauHash', 'SoLanSai', 'KhoaDenLuc', 'Timestamp', 'ID', 'IDPhieu']);
const moTaDong = r => Object.entries(r).filter(([k, v]) => !KHONG_GHI_NHAT_KY.has(k) && v !== null && v !== '' && v !== 0).map(([k, v]) => `${k}: ${v}`).join(', ');
async function chupTruocKhiXoa(env, params) {
  const a = params.action;
  if (XOA_PHIEU[a]) {
    const [bang, ct] = XOA_PHIEU[a];
    const p = await first(env, `SELECT * FROM "${bang}" WHERE "IDPhieu" = ?1`, params.idPhieu);
    if (!p) return '';
    const dong = await allRaw(env, `SELECT * FROM "${ct}" WHERE "IDPhieu" = ?1`, params.idPhieu);
    return `Đã xoá phiếu ${soCT(p)} [${moTaDong(p)}]. ${dong.length} dòng: ${dong.map(d => `${d.TenHH || d.MaHH} x ${d.SoLuong ?? ''} ${d.DVT || ''}${d.DonGia ? ' @ ' + d.DonGia : ''}`).join('; ')}`;
  }
  if (XOA_DONG[a]) {
    const [bang, cot, ts] = XOA_DONG[a];
    const r = await first(env, `SELECT * FROM "${bang}" WHERE "${cot}" = ?1`, params[ts]);
    return r ? `Đã xoá [${moTaDong(r)}]` : '';
  }
  return '';
}

const WRITE_ACTIONS = new Set([
  'saveHangHoa', 'deleteHangHoa', 'tinhLaiTonKho', 'apDungDonViDongCu',
  'saveNhaCungCap', 'deleteNhaCungCap',
  'saveKhachHang', 'deleteKhachHang',
  'saveNhapKho', 'suaPhieuNhap', 'capNhatDaTraNCC', 'xoaPhieuNhap',
  'saveXuatBan', 'suaPhieuXuat', 'capNhatHoaDonXuatBan', 'capNhatDaThuKH', 'xoaPhieuXuat',
  'saveSuaChua', 'suaPhieuSuaChua', 'capNhatTrangThaiSuaChua', 'capNhatHoaDonSuaChua', 'capNhatDaThuSuaChua', 'xoaPhieuSuaChua',
  'saveGiaCong', 'suaPhieuGiaCong', 'capNhatTrangThaiGiaCong', 'capNhatHoaDonGiaCong', 'capNhatThanhToanGiaCong', 'xoaPhieuGiaCong',
  'saveNguoiDung', 'deleteNguoiDung', 'khoaMoNguoiDung',
  'bulkCapNhatHoaDon', 'importLichSuTuBangKe', 'importChiTietBKMVBR',
  'saveThuChi', 'xoaThuChi', 'capNhatSoDuDauKy', 'capNhatCauHinhThanhToan',
  'capNhatThongTinCongTy', 'saveBaoGia', 'capNhatTrangThaiBaoGia', 'xoaBaoGia', 'saveKiemKe', 'xoaKiemKe',
  'saveTraHang', 'xoaTraHang', 'capNhatHoaDonTraHang', 'hoanTienTraHang', 'khoaSo', 'moKhoaSo',
  'saveThanhToan', 'chuyenDuVaoUngTruoc', 'hoanUngTruoc', 'huyCanTru', 'capNhatHanThanhToan', 'capNhatCauHinhCongNo'
]);

// ================== CẤU TRÚC DỮ LIỆU (NGUỒN DUY NHẤT — schema.sql sinh ra từ đây) ==================
const T = 'TEXT', R = 'REAL';
const CT_COLS = { IDPhieu: T, MaHH: T, TenHH: T, SoLuong: R, DonGia: R, ThanhTien: R, ThueSuat: T, TienThue: R, ThanhTienSauThue: R, DVT: T, HeSoQuyDoi: R, SoLuongQuyDoi: R };
const SCHEMA = {
  Config: { pk: 'Key', cols: { Key: T, Value: T } },
  NguoiDung: { pk: 'MaNV', cols: { MaNV: T, HoTen: T, TenDangNhap: T, MatKhauHash: T, VaiTro: T, TrangThai: T, NgayTao: T, SoLanSai: R, KhoaDenLuc: T } },
  Phien: { pk: 'TokenHash', cols: { TokenHash: T, MaNV: T, CreatedAt: T } },
  HangHoa: { pk: 'MaHH', cols: { MaHH: T, TenHH: T, Loai: T, DVT: T, GiaVonTB: R, GiaBan: R, TonKho: R, TonKhoToiThieu: R, GhiChu: T, NgayTao: T, DVTNhap: T, HeSoQuyDoi: R, BaoHanhThang: R } },
  NhaCungCap: { pk: 'MaNCC', cols: { MaNCC: T, TenNCC: T, MST: T, DiaChi: T, SDT: T, Email: T, GhiChu: T, SoNgayNo: R } },
  KhachHang: { pk: 'MaKH', cols: { MaKH: T, TenKH: T, MST: T, DiaChi: T, SDT: T, Email: T, GhiChu: T, SoNgayNo: R, HanMucNo: R } },
  NhapKho: { pk: 'IDPhieu', cols: { IDPhieu: T, Ngay: T, MaNCC: T, TenNCC: T, SoHDMuaVao: T, GhiChu: T, TongTienTruocThue: R, TongTienThue: R, TongTien: R, DaTra: R, NguoiTao: T, Timestamp: T, TienTraLai: R, SoCT: T, HanThanhToan: T } },
  NhapKhoCT: { auto: 'ID', cols: CT_COLS },
  XuatBan: { pk: 'IDPhieu', cols: { IDPhieu: T, Ngay: T, MaKH: T, TenKH: T, MSTKhachHang: T, SoHDDT: T, KyHieuHD: T, GhiChu: T, TongTienTruocThue: R, TongTienThue: R, TongTien: R, DaThu: R, TrangThaiHD: T, NguoiTao: T, Timestamp: T, TienTraLai: R, SoCT: T, HanThanhToan: T } },
  XuatBanCT: { auto: 'ID', cols: { ...CT_COLS, GiaVon: R, SoSerial: T, BaoHanhThang: R } },
  SuaChua: {
    pk: 'IDPhieu', cols: {
      IDPhieu: T, Ngay: T, MaKH: T, TenKH: T, SDT: T, ThietBi: T, TinhTrangTiepNhan: T, PhuKienKemTheo: T,
      NguoiPhuTrach: T, TrangThai: T, NgayHenTra: T, NgayHoanThanh: T,
      TienCong: R, TienCongThueSuat: T, TienCongThue: R, TongTienLinhKien: R, TongTienLinhKienThue: R,
      TongTienTruocThue: R, TongTienThue: R, TongTien: R, DaThu: R,
      SoHDDT: T, KyHieuHD: T, TrangThaiHD: T, BaoHanhNgay: R, GhiChu: T, NguoiTao: T, Timestamp: T, SoCT: T
    }
  },
  SuaChuaCT: { auto: 'ID', cols: { ...CT_COLS, GiaVon: R } },
  GiaCong: {
    pk: 'IDPhieu', cols: {
      IDPhieu: T, Loai: T, Ngay: T, MaDoiTac: T, TenDoiTac: T, MoTaCongViec: T, SoLuongSanPham: R, DonViTinh: T,
      ChiPhiGiaCongTruocThue: R, ThueSuatGiaCong: T, TienThueGiaCong: R, ChiPhiGiaCong: R,
      TrangThai: T, NgayHenTra: T, NgayHoanThanh: T, DaThu: R, DaTra: R,
      SoHDDT: T, KyHieuHD: T, TrangThaiHD: T, GhiChu: T, NguoiTao: T, Timestamp: T, SoCT: T
    }
  },
  GiaCongCT: { auto: 'ID', cols: { ...CT_COLS, GiaVon: R } },
  SoQuy: { pk: 'IDPhieu', cols: { IDPhieu: T, Ngay: T, Loai: T, NhomMuc: T, SoTien: R, PhuongThuc: T, NguonGoc: T, MoTa: T, NguoiTao: T, Timestamp: T, SoCT: T, MaNhom: T } },
  NhatKyHoatDong: { auto: 'ID', cols: { Timestamp: T, NguoiDung: T, HanhDong: T, ChiTiet: T } },
  // Mới: dòng điều chỉnh tồn (hiện chỉ sinh khi chuyển dữ liệu, để giữ đúng số tồn thực tế trên Sheet cũ).
  // Được cộng vào sổ kho như mọi phiếu khác. DonGiaQuyDoi (nếu có) là giá vốn/đơn vị chính của phần tăng thêm.
  // IDPhieu (thêm 10/2026): dòng sinh từ phiếu Kiểm kê / Tồn đầu kỳ ghi mã phiếu KiemKe để xoá phiếu là gỡ đúng các dòng
  // đó; dòng sinh khi chuyển dữ liệu từ Sheet để trống. CSDL đang chạy được tự thêm cột này (damBaoCauTruc).
  DieuChinhKho: { auto: 'ID', cols: { MaHH: T, Ngay: T, SoLuongQuyDoi: R, DonGiaQuyDoi: R, LyDo: T, NguoiTao: T, Timestamp: T, IDPhieu: T } },
  // Báo giá (thêm 10/2026): KHÔNG đụng tới tồn kho/giá vốn (không nằm trong SQL_TON_THEO_SO). Chốt báo giá = tạo phiếu
  // xuất bán từ báo giá -> TrangThai 'DaChot' + IDPhieuXuat ghi trong CÙNG giao dịch với phiếu xuất.
  BaoGia: {
    pk: 'IDPhieu', cols: {
      IDPhieu: T, SoBaoGia: T, Ngay: T, HieuLucDen: T, MaKH: T, TenKH: T, MSTKhachHang: T, DiaChiKH: T, NguoiLienHe: T,
      TieuDe: T, DieuKhoan: T, GhiChu: T, TongTienTruocThue: R, TongTienThue: R, TongTien: R,
      TrangThai: T, IDPhieuXuat: T, NguoiTao: T, Timestamp: T
    }
  },
  BaoGiaCT: { auto: 'ID', cols: CT_COLS },
  // Phiếu kiểm kê / nhập tồn đầu kỳ (thêm 10/2026). Phần làm thay đổi tồn kho nằm ở DieuChinhKho (cùng IDPhieu);
  // KiemKeCT chỉ lưu lại số sổ sách / thực tế / chênh lệch lúc lập để xem lại và in biên bản.
  KiemKe: { pk: 'IDPhieu', cols: { IDPhieu: T, Ngay: T, Loai: T, GhiChu: T, SoMatHang: R, GiaTriChenhLech: R, NguoiTao: T, Timestamp: T, SoCT: T } },
  KiemKeCT: { auto: 'ID', cols: { IDPhieu: T, MaHH: T, TenHH: T, DVT: T, TonSo: R, ThucTe: R, ChenhLech: R, DonGia: R, LyDo: T } },
  // Phiếu trả hàng (thêm 12/2026): Loai 'TraBan' = khách trả lại hàng đã bán, 'TraMua' = mình trả lại nhà cung cấp. Luôn gắn
  // với 1 phiếu gốc; TraHangCT.IDCTGoc là ID dòng của XuatBanCT (TraBan) hoặc NhapKhoCT (TraMua). Tổng tiền hàng trả chép sang
  // cột TienTraLai của phiếu gốc nên còn nợ = TongTien - TienTraLai - DaThu/DaTra. LanTra: thứ tự lần trả của phiếu gốc, khoá
  // duy nhất -> 2 người lưu cùng lúc thì chỉ 1 phiếu được ghi, không trả vượt số đã bán.
  TraHang: {
    pk: 'IDPhieu', cols: {
      IDPhieu: T, Loai: T, IDPhieuGoc: T, LanTra: R, Ngay: T, MaDoiTac: T, TenDoiTac: T, LyDo: T, SoHD: T, KyHieuHD: T,
      TongTienTruocThue: R, TongTienThue: R, TongTien: R, NguoiTao: T, Timestamp: T, SoCT: T
    }
  },
  TraHangCT: { auto: 'ID', cols: { ...CT_COLS, Loai: T, IDCTGoc: R, GiaVon: R } },
  // Lịch sử khoá / mở khoá sổ, kèm số dư chụp lúc khoá để sau này kiểm lại kỳ đã khoá có bị lệch không.
  // Ngày đang khoá nằm ở Config 'NgayKhoaSo'.
  KhoaSo: { auto: 'ID', cols: { ThaoTac: T, NgayKhoa: T, NgayKhoaCu: T, LyDo: T, TienMat: R, ChuyenKhoan: R, The: R, PhaiThu: R, PhaiTra: R, GiaTriTon: R, NguoiTao: T, Timestamp: T } },
  // Tiền ứng trước (thêm 12/2026). Tiền vào/ra là dòng Sổ quỹ có NguonGoc 'UngTruoc:KH:<MaKH>' / 'UngTruoc:NCC:<MaNCC>'.
  // Dùng tiền đó trả cho phiếu = 1 dòng CanTru (không có tiền mặt chạy): SoTien > 0 trừ ứng trước vào phiếu, < 0 chuyển tiền
  // thu dư của phiếu thành ứng trước. Còn ứng trước của đối tác = tiền trong Sổ quỹ - tổng CanTru.
  CanTru: { pk: 'IDCanTru', cols: { IDCanTru: T, Ngay: T, LoaiDT: T, MaDoiTac: T, Bang: T, IDPhieu: T, SoTien: R, NguoiTao: T, Timestamp: T } },
  // Mỗi lần bấm Lưu 1 khoản tiền gửi kèm 1 khoá; trùng khoá -> cả giao dịch bị huỷ, không ghi tiền 2 lần (xem ghiTienMotLan).
  GuiMotLan: { pk: 'Khoa', cols: { Khoa: T, Timestamp: T } },
  // Mới: mỗi giao dịch SePay đã xử lý 1 dòng, MaGiaoDich là khoá chính -> chặn xử lý trùng.
  SePayGiaoDich: { pk: 'MaGiaoDich', cols: { MaGiaoDich: T, ThoiGian: T, SoTien: R, NoiDung: T, IDPhieu: T, KetQua: T, Timestamp: T } }
};
const INDEXES = [
  ['ix_nguoidung_tendangnhap', 'NguoiDung', ['TenDangNhap'], true],
  ['ix_phien_manv', 'Phien', ['MaNV']],
  ['ix_hanghoa_loai', 'HangHoa', ['Loai']],
  ['ix_ncc_mst', 'NhaCungCap', ['MST']],
  ['ix_kh_mst', 'KhachHang', ['MST']],
  ['ix_nhapkho_ngay', 'NhapKho', ['Ngay']], ['ix_nhapkho_ts', 'NhapKho', ['Timestamp']], ['ix_nhapkho_sohd', 'NhapKho', ['SoHDMuaVao']],
  ['ix_nhapkhoct_phieu', 'NhapKhoCT', ['IDPhieu']], ['ix_nhapkhoct_mahh', 'NhapKhoCT', ['MaHH']],
  ['ix_xuatban_ngay', 'XuatBan', ['Ngay']], ['ix_xuatban_ts', 'XuatBan', ['Timestamp']], ['ix_xuatban_sohd', 'XuatBan', ['SoHDDT']],
  ['ix_xuatbanct_phieu', 'XuatBanCT', ['IDPhieu']], ['ix_xuatbanct_mahh', 'XuatBanCT', ['MaHH']],
  ['ix_suachua_ngay', 'SuaChua', ['Ngay']], ['ix_suachua_ts', 'SuaChua', ['Timestamp']],
  ['ix_suachuact_phieu', 'SuaChuaCT', ['IDPhieu']], ['ix_suachuact_mahh', 'SuaChuaCT', ['MaHH']],
  ['ix_giacong_ngay', 'GiaCong', ['Ngay']], ['ix_giacong_ts', 'GiaCong', ['Timestamp']],
  ['ix_giacongct_phieu', 'GiaCongCT', ['IDPhieu']], ['ix_giacongct_mahh', 'GiaCongCT', ['MaHH']],
  ['ix_soquy_ngay', 'SoQuy', ['Ngay']], ['ix_soquy_nguongoc', 'SoQuy', ['NguonGoc']], ['ix_soquy_ts', 'SoQuy', ['Timestamp']],
  ['ix_nhatky_ts', 'NhatKyHoatDong', ['Timestamp']],
  ['ix_dieuchinh_mahh', 'DieuChinhKho', ['MaHH']], ['ix_dieuchinh_phieu', 'DieuChinhKho', ['IDPhieu']],
  ['ix_baogia_ngay', 'BaoGia', ['Ngay']], ['ix_baogia_ts', 'BaoGia', ['Timestamp']], ['ix_baogia_so', 'BaoGia', ['SoBaoGia']],
  ['ix_baogia_xuat', 'BaoGia', ['IDPhieuXuat']], ['ix_baogiact_phieu', 'BaoGiaCT', ['IDPhieu']], ['ix_baogiact_mahh', 'BaoGiaCT', ['MaHH']],
  ['ix_kiemke_ts', 'KiemKe', ['Timestamp']], ['ix_kiemkect_phieu', 'KiemKeCT', ['IDPhieu']],
  ['ix_trahang_ngay', 'TraHang', ['Ngay']], ['ix_trahang_goc', 'TraHang', ['IDPhieuGoc', 'LanTra'], true],
  ['ix_trahangct_phieu', 'TraHangCT', ['IDPhieu']], ['ix_trahangct_mahh', 'TraHangCT', ['MaHH']], ['ix_trahangct_goc', 'TraHangCT', ['IDCTGoc']],
  ['ix_cantru_phieu', 'CanTru', ['IDPhieu']], ['ix_cantru_doitac', 'CanTru', ['MaDoiTac']], ['ix_soquy_nhom', 'SoQuy', ['MaNhom']], ['ix_soquy_soct', 'SoQuy', ['SoCT']],
  ...['XuatBan', 'NhapKho', 'SuaChua', 'GiaCong', 'TraHang', 'KiemKe'].map(b => ['ix_' + b.toLowerCase() + '_soct', b, ['SoCT'], true])
];

// ===== TỰ NÂNG CẤP CẤU TRÚC CSDL ĐANG CHẠY THẬT =====
// CSDL thật đã có dữ liệu nhiều tháng, không tạo lại được. Khi bản mới thêm BẢNG hoặc CỘT, Worker tự bổ sung ngay lần
// đầu chạy (mỗi lần Cloudflare khởi động lại Worker kiểm 1 lần, ~3-4 lượt gọi D1):
//   (1) bảng HangHoa chưa có -> CSDL trống, KHÔNG tự tạo (vẫn khởi tạo qua migrate.html như cũ);
//   (2) cột thêm SAU khi CSDL đã chạy (khai trong COT_THEM_SAU) mà còn thiếu thì ALTER TABLE ADD COLUMN (chỉ THÊM cột);
//   (3) CREATE TABLE / INDEX IF NOT EXISTS cho mọi bảng (bảng mới như BaoGia, KiemKe được tạo ở đây).
// Không dùng PRAGMA (D1 bản thật có thể chặn); cột đang có đọc từ câu CREATE TABLE trong sqlite_master (SQLite tự cập nhật khi
// thêm cột) nên mỗi lần khởi động chỉ tốn 1 câu, mọi ALTER gom 1 batch. Lỗi ở bước này KHÔNG chặn app: ghi log, 60 giây sau thử lại.
// THÊM CỘT MỚI VÀO BẢNG CŨ VỀ SAU: khai vào SCHEMA + thêm [bảng, cột] vào COT_THEM_SAU.
const COT_THEM_SAU = [['DieuChinhKho', 'IDPhieu'], ['XuatBan', 'TienTraLai'], ['NhapKho', 'TienTraLai'],
  ['SuaChuaCT', 'GiaVon'], ['GiaCongCT', 'GiaVon'], ['KhachHang', 'SoNgayNo'], ['KhachHang', 'HanMucNo'], ['NhaCungCap', 'SoNgayNo'], ['XuatBan', 'HanThanhToan'], ['NhapKho', 'HanThanhToan'], ['SoQuy', 'MaNhom'], ['HangHoa', 'BaoHanhThang'], ['XuatBanCT', 'SoSerial'], ['XuatBanCT', 'BaoHanhThang'],
  ...['XuatBan', 'NhapKho', 'SuaChua', 'GiaCong', 'TraHang', 'KiemKe', 'SoQuy'].map(b => [b, 'SoCT'])];
let _cauTruc = { xong: false, henThuLai: 0, dangChay: null };
async function damBaoCauTruc(env) {
  if (_cauTruc.xong) return;
  if (_cauTruc.dangChay) return _cauTruc.dangChay;
  if (Date.now() < _cauTruc.henThuLai) return;
  _cauTruc.dangChay = (async () => {
    const db = env.DB;
    const docBang = async () => { const m = {}; (await db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all()).results.forEach(t => { m[t.name] = String(t.sql || ''); }); return m; };
    const bang = await docBang();
    if (!bang.HangHoa) return; // CSDL trống -> để migrate.initSchema tạo (lần sau kiểm lại)
    const conThieu = ds => COT_THEM_SAU.filter(([b, c]) => ds[b] && !new RegExp(`["\\[\`\\s(,]${c}["\\]\`\\s]`).test(ds[b]));
    const thieu = conThieu(bang);
    if (thieu.length) {
      try { await db.batch(thieu.map(([b, c]) => db.prepare(`ALTER TABLE "${b}" ADD COLUMN "${c}" ${SCHEMA[b].cols[c]}`))); }
      catch (e) { if (conThieu(await docBang()).length) throw e; } // 2 Worker cùng thêm 1 lúc: Worker kia đã thêm xong thì đi tiếp
    }
    await db.batch(schemaStatements().map(s => db.prepare(s)));
    await danhSoPhieuCu(env);
    await buGiaVonVatTu(env);
    _cauTruc.xong = true;
  })().catch(e => { _cauTruc.henThuLai = Date.now() + 60000; console.error('[phuonglinh-erp] damBaoCauTruc', String((e && e.message) || e)); })
    .finally(() => { _cauTruc.dangChay = null; });
  return _cauTruc.dangChay;
}

// ===== SỐ CHỨNG TỪ THEO NĂM: XB26-0001, NK26-0001, PT26-0001... =====
// IDPhieu vẫn là khoá thật (liên kết dữ liệu, nội dung chuyển khoản SePay); SoCT chỉ để người đọc. Số cấp NGAY TRONG giao dịch ghi
// phiếu = số lớn nhất của năm + 1 nên không trùng; hoàn tác / xoá phiếu mới nhất thì số đó được dùng lại.
const TIEN_TO_SO = { XuatBan: 'XB', NhapKho: 'NK', SuaChua: 'SC', GiaCong: 'GC', TraHang: 'TH', KiemKe: 'KK' };
const tienToSo = (bang, row) => (bang === 'SoQuy' ? (row.Loai === 'Thu' ? 'PT' : 'PC') : TIEN_TO_SO[bang]) + String(row.Ngay || '').slice(2, 4) + '-';
const soCT = p => p.SoCT || p.IDPhieu || '';
// rows: các dòng VỪA INSERT trong cùng batch ({ IDPhieu, Ngay, Loai, MaNhom }). Các dòng Sổ quỹ cùng MaNhom (1 phiếu thu trả nhiều phiếu) chung 1 số.
function lenhDanhSo(env, bang, rows) {
  const nhom = {};
  rows.forEach(x => { if (!/^\d{4}-/.test(String(x.Ngay || ''))) return; const t = tienToSo(bang, x); (nhom[t] = nhom[t] || []).push(x); });
  const khoa = bang === 'SoQuy' ? `COALESCE("SoQuy"."MaNhom","SoQuy"."IDPhieu")` : `"${bang}"."IDPhieu"`;
  return Object.entries(nhom).map(([t, ds]) => env.DB.prepare(`UPDATE "${bang}" SET "SoCT" = ?1 || printf('%04d',
      (SELECT COALESCE(MAX(CAST(substr("SoCT",6) AS INTEGER)),0) FROM "${bang}" WHERE "SoCT" >= ?1 AND "SoCT" < ?2) + 1 + (SELECT j.key FROM json_each(?3) j WHERE j.value = ${khoa}))
    WHERE "IDPhieu" IN (SELECT value FROM json_each(?4))`).bind(t, t.slice(0, -1) + '.', JSON.stringify(duyNhat(ds.map(x => (bang === 'SoQuy' && x.MaNhom) || x.IDPhieu))), JSON.stringify(ds.map(x => x.IDPhieu))));
}
async function docSoCT(env, bang, id) { const x = await first(env, `SELECT "SoCT" FROM "${bang}" WHERE "IDPhieu" = ?1`, id); return (x && x.SoCT) || null; }
// Sửa phiếu sang năm khác thì cấp số mới theo năm đó.
const lenhDoiNam = (env, bang, phieuCu, ngayMoi) => String(phieuCu.Ngay || '').slice(0, 4) === String(ngayMoi || '').slice(0, 4) && phieuCu.SoCT ? [] : lenhDanhSo(env, bang, [{ IDPhieu: phieuCu.IDPhieu, Ngay: ngayMoi }]);
// Lần đầu có cột SoCT: đánh số cho toàn bộ phiếu cũ theo thứ tự ngày trong từng năm. Bảng đã có dù chỉ 1 số thì thôi.
async function danhSoPhieuCu(env) {
  const bangs = [...Object.keys(TIEN_TO_SO), 'SoQuy'];
  const r = await first(env, `SELECT ${bangs.map(b => `(SELECT COUNT(*) FROM (SELECT 1 FROM "${b}" WHERE "SoCT" IS NOT NULL LIMIT 1)) "${b}_co", (SELECT COUNT(*) FROM (SELECT 1 FROM "${b}" LIMIT 1)) "${b}_dong"`).join(', ')}`);
  const can = bangs.filter(b => !r[b + '_co'] && r[b + '_dong']);
  if (!can.length) return;
  await env.DB.batch(can.map(b => {
    const tt = b === 'SoQuy' ? `CASE "Loai" WHEN 'Thu' THEN 'PT' ELSE 'PC' END` : `'${TIEN_TO_SO[b]}'`;
    return env.DB.prepare(`UPDATE "${b}" SET "SoCT" = t.so FROM (SELECT "IDPhieu" id, ${tt} || substr("Ngay",3,2) || '-' || printf('%04d', ROW_NUMBER() OVER (PARTITION BY ${b === 'SoQuy' ? '"Loai", ' : ''}substr("Ngay",1,4) ORDER BY "Ngay", "Timestamp", rowid)) so
      FROM "${b}" WHERE "Ngay" LIKE '20__-%') t WHERE t.id = "${b}"."IDPhieu"`);
  }));
}

// Phiếu sửa chữa / gia công lập trước khi có cột GiaVon: tính giá vốn linh kiện, vật tư theo đúng thứ tự sổ kho rồi ghi bổ sung.
// Chỉ điền dòng còn trống nên chạy lại bao nhiêu lần cũng không đổi số đã ghi.
async function buGiaVonVatTu(env) {
  const thieu = await allRaw(env, `SELECT "MaHH" FROM "SuaChuaCT" WHERE "GiaVon" IS NULL UNION SELECT "MaHH" FROM "GiaCongCT" WHERE "GiaVon" IS NULL`);
  if (!thieu.length) return;
  await tinhLaiGiaVon(env, thieu.map(x => x.MaHH), { buVatTu: true });
  await env.DB.batch(['SuaChuaCT', 'GiaCongCT'].map(b => env.DB.prepare(`UPDATE "${b}" SET "GiaVon" = 0 WHERE "GiaVon" IS NULL`))); // dịch vụ, mặt hàng đã xoá
}

function schemaStatements() {
  const out = [];
  for (const [ten, def] of Object.entries(SCHEMA)) {
    const cot = [];
    if (def.auto) cot.push(`"${def.auto}" INTEGER PRIMARY KEY`);
    for (const [c, kieu] of Object.entries(def.cols)) cot.push(`"${c}" ${kieu}${def.pk === c ? ' PRIMARY KEY' : ''}`);
    out.push(`CREATE TABLE IF NOT EXISTS "${ten}" (${cot.join(', ')})`);
  }
  for (const [ten, bang, cols, unique] of INDEXES) {
    out.push(`CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS "${ten}" ON "${bang}" (${cols.map(c => `"${c}"`).join(', ')})`);
  }
  return out;
}

const CT_TABLE = { NhapKho: 'NhapKhoCT', XuatBan: 'XuatBanCT', SuaChua: 'SuaChuaCT', GiaCong: 'GiaCongCT' };
const colsOf = bang => Object.keys(SCHEMA[bang].cols);

// ================== TIỆN ÍCH ==================
class LoiNghiepVu extends Error {}
const loi = msg => new LoiNghiepVu(msg);

function vnParts(d = new Date()) {
  const t = new Date(d.getTime() + 7 * 3600 * 1000);
  return { y: t.getUTCFullYear(), M: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), m: t.getUTCMinutes(), s: t.getUTCSeconds(), ms: t.getUTCMilliseconds() };
}
const p2 = n => String(n).padStart(2, '0');
const tienVN = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const ngayVN = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || ''); };
function homNayVN() { const p = vnParts(); return `${p.y}-${p2(p.M)}-${p2(p.d)}`; }
function thangVN(lech = 0) { const p = vnParts(); let y = p.y, M = p.M + lech; while (M < 1) { M += 12; y--; } while (M > 12) { M -= 12; y++; } return `${y}-${p2(M)}`; }
const bayGio = () => new Date().toISOString();

let _idCounter = 0;
function taoId(prefix) {
  _idCounter++;
  const p = vnParts();
  const stamp = `${String(p.y).slice(2)}${p2(p.M)}${p2(p.d)}${p2(p.h)}${p2(p.m)}${p2(p.s)}${String(p.ms).padStart(3, '0')}`;
  return `${prefix}${stamp}${_idCounter}`;
}

// Thuế suất hợp lệ: '0', '5', '8', '10', 'KCT' — giống hệt tinhTienThue() của Code.gs
function tinhTienThue(soTienTruocThue, thueSuat) {
  if (!thueSuat || thueSuat === 'KCT') return 0;
  const rate = parseFloat(String(thueSuat).replace('%', '').trim());
  if (isNaN(rate)) return 0;
  return Math.round((Number(soTienTruocThue) || 0) * rate / 100);
}

function chuanHoaMST(mst) {
  let s = String(mst || '').replace(/\D/g, '');
  if (s.length === 9) s = '0' + s;
  if (s.length === 12) s = '0' + s;
  return s;
}
// Số hoá đơn dùng để SO TRÙNG (không đổi giá trị lưu): bảng kê Excel mới ghi "00001794", XML/nhập tay ghi "1794"
// -> trước đây coi là 2 hoá đơn khác nhau nên nhập trùng (tồn kho x2). Bỏ khoảng trắng + số 0 đầu, không phân biệt hoa/thường.
const chuanHoaSoHD = so => String(so || '').replace(/\s+/g, '').toUpperCase().replace(/^0+(?=.)/, '');
// Số HĐ đánh lại từ 1 mỗi năm (theo ký hiệu) -> khoá trùng gồm cả NĂM, tránh bỏ nhầm hoá đơn năm sau cùng số.
const khoaHoaDon = (so, mst, ngay) => chuanHoaSoHD(so) + '|' + chuanHoaMST(mst) + '|' + String(ngay || '').slice(0, 4);
const SQL_SO_HD_CHUAN = cot => `ltrim(upper(replace(replace(replace(${cot},' ',''),char(9),''),char(10),'')),'0')`;
const chuanHoaTen = ten => String(ten || '').trim().toLowerCase().replace(/\s+/g, ' ');
const tong = (arr, f) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const duyNhat = arr => [...new Set(arr.filter(Boolean))];

// Giá trị ghi xuống D1 theo đúng kiểu cột: cột TEXT luôn ghi chuỗi (tránh 8 -> '8.0', mất số 0 đầu MST/SĐT),
// cột REAL luôn ghi số hoặc NULL.
function giaTriCot(bang, cot, v) {
  const kieu = SCHEMA[bang].cols[cot];
  if (kieu === R) {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (v === null || v === undefined) return null;
  return typeof v === 'string' ? v : String(v);
}

// Dòng đọc từ D1: NULL -> '' (giống ô trống của Google Sheet, để giao diện cũ hiển thị y như trước).
function chuanHoaDong(row) {
  const o = {};
  for (const k in row) o[k] = row[k] === null ? '' : row[k];
  return o;
}

function lenhThem(db, bang, rows, cols, cheDo = 'INSERT') {
  cols = cols || colsOf(bang);
  const soDongMoiLenh = Math.max(1, Math.floor(100 / cols.length));
  const lenh = [];
  for (let i = 0; i < rows.length; i += soDongMoiLenh) {
    const nhom = rows.slice(i, i + soDongMoiLenh);
    const params = [];
    nhom.forEach(r => cols.forEach(c => params.push(giaTriCot(bang, c, r[c]))));
    const values = nhom.map(() => '(' + cols.map(() => '?').join(',') + ')').join(',');
    lenh.push(db.prepare(`${cheDo} INTO "${bang}" (${cols.map(c => `"${c}"`).join(',')}) VALUES ${values}`).bind(...params));
  }
  return lenh;
}

async function all(env, sql, ...params) { const r = await env.DB.prepare(sql).bind(...params).all(); return r.results.map(chuanHoaDong); }
async function allRaw(env, sql, ...params) { const r = await env.DB.prepare(sql).bind(...params).all(); return r.results; }
async function first(env, sql, ...params) { return env.DB.prepare(sql).bind(...params).first(); }
async function run(env, sql, ...params) { return env.DB.prepare(sql).bind(...params).run(); }

async function docConfig(env) {
  const rows = await allRaw(env, `SELECT "Key", "Value" FROM "Config"`);
  const m = {}; rows.forEach(r => { m[r.Key] = r.Value; }); return m;
}
const lenhGhiConfig = (env, key, value) => env.DB.prepare(`INSERT INTO "Config" ("Key","Value") VALUES (?1, ?2) ON CONFLICT("Key") DO UPDATE SET "Value" = excluded."Value"`).bind(key, value == null ? '' : String(value));

// ================== KHOÁ SỔ: CHẶN GHI VÀO KỲ ĐÃ KHOÁ ==================
// Mọi chứng từ có Ngay <= Config.NgayKhoaSo là chỉ đọc. Tồn kho, công nợ, quỹ đều suy ra từ chứng từ nên số cuối kỳ đã khoá
// đứng yên khi không chứng từ nào trong kỳ bị thêm / sửa / xoá. HÀM GHI MỚI VỀ SAU PHẢI GỌI chanKhoaSo với ngày cũ và ngày mới.
async function docNgayKhoa(env) {
  const r = await first(env, `SELECT "Value" v FROM "Config" WHERE "Key" = 'NgayKhoaSo'`);
  return String((r && r.v) || '');
}
const laNgayISO = s => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(s || ''));
// Chặn gõ nhầm ngày (2062 thay vì 2026, 31/02...). Chứng từ được ghi trước hôm nay tối đa SO_NGAY_GHI_TRUOC ngày.
const NGAY_SOM_NHAT = '2015-01-01', SO_NGAY_GHI_TRUOC = 7;
const ngayCoThat = s => laNgayISO(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
function kiemNgayChungTu(ngay, nhan = 'ngày phiếu') {
  if (!ngayCoThat(ngay)) throw loi(`NGAY_KHONG_HOP_LE: ${nhan} "${ngay || ''}" không đúng`);
  const muonNhat = ngayLuiVN(-SO_NGAY_GHI_TRUOC);
  if (ngay < NGAY_SOM_NHAT || ngay > muonNhat) throw loi(`NGAY_KHONG_HOP_LE: ${nhan} ${ngayVN(ngay)} không hợp lý, chỉ nhận từ ${ngayVN(NGAY_SOM_NHAT)} đến ${ngayVN(muonNhat)}. Kiểm tra lại năm, tháng.`);
  return ngay;
}
// Ngày hẹn, hạn thanh toán, hiệu lực báo giá được ở tương lai xa hơn nhưng vẫn phải là ngày có thật; để trống thì thôi.
function kiemNgayXa(ngay, nhan) {
  if (!ngay) return ngay;
  if (!ngayCoThat(ngay) || ngay < NGAY_SOM_NHAT || Number(ngay.slice(0, 4)) > Number(homNayVN().slice(0, 4)) + 5) throw loi(`NGAY_KHONG_HOP_LE: ${nhan} "${ngay}" không hợp lý`);
  return ngay;
}
const thuocKyKhoa = (ngay, khoa) => !!khoa && String(ngay || '').slice(0, 10) <= khoa;
const loiKhoaSo = (khoa, viec) => loi(`DA_KHOA_SO: Sổ đã khoá đến hết ngày ${ngayVN(khoa)} nên ${viec}. Nếu thật sự cần sửa, Quản trị viên mở khoá ở Báo cáo, mục Khoá sổ.`);
async function chanKhoaSo(env, ...ngays) {
  const khoa = await docNgayKhoa(env);
  if (!khoa) return khoa;
  for (const n of ngays) {
    if (n && !laNgayISO(String(n).slice(0, 10))) throw loi(`NGAY_KHONG_HOP_LE: ngày "${n}" không đúng dạng năm-tháng-ngày`);
    if (thuocKyKhoa(n, khoa)) throw loiKhoaSo(khoa, `chứng từ ngày ${n ? ngayVN(n) : '(để trống)'} không thêm, sửa hay xoá được`);
  }
  return khoa;
}

function lenhNhatKy(env, nguoiDung, hanhDong, chiTiet, toiDa = 300) {
  return env.DB.prepare(`INSERT INTO "NhatKyHoatDong" ("Timestamp","NguoiDung","HanhDong","ChiTiet") VALUES (?1,?2,?3,?4)`)
    .bind(bayGio(), nguoiDung || '', hanhDong || '', String(chiTiet || '').substring(0, toiDa));
}

// ================== MẬT KHẨU & PHIÊN ==================
const te = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function sha256Hex(s) { const h = await crypto.subtle.digest('SHA-256', te.encode(s)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function sha256B64(s) { return b64(await crypto.subtle.digest('SHA-256', te.encode(s))); }
function soSanhDeu(a, b) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

async function pbkdf2(pw, salt, vong) {
  const key = await crypto.subtle.importKey('raw', te.encode(pw || ''), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: vong }, key, 256));
}
async function bamMatKhau(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_VONG}$${b64(salt)}$${await pbkdf2(pw, salt, PBKDF2_VONG)}`;
}
// Trả về { dung, canNangCap }. Mật khẩu chuyển từ bản GAS (SHA-256 không salt, dạng base64) vẫn đăng nhập
// được như cũ, và được TỰ ĐỘNG băm lại bằng PBKDF2 ngay lần đăng nhập đúng đầu tiên.
async function kiemMatKhau(pw, luu) {
  luu = String(luu || '');
  if (luu.startsWith('pbkdf2$')) {
    const [, vong, salt, hash] = luu.split('$');
    const tinh = await pbkdf2(pw, unb64(salt), Number(vong));
    return { dung: soSanhDeu(tinh, hash), canNangCap: Number(vong) < PBKDF2_VONG };
  }
  if (!luu) return { dung: false, canNangCap: false };
  return { dung: soSanhDeu(await sha256B64(pw || ''), luu), canNangCap: true };
}
function taoToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function handleLogin(env, tenDangNhap, password) {
  const user = await first(env, `SELECT * FROM "NguoiDung" WHERE "TenDangNhap" = ?1`, String(tenDangNhap || ''));
  if (!user) return { success: false, error: 'SAI_TAI_KHOAN' };
  if (user.TrangThai !== 'Active') return { success: false, error: 'TAI_KHOAN_BI_KHOA' };
  if (user.KhoaDenLuc && user.KhoaDenLuc > bayGio()) return { success: false, error: 'TAM_KHOA_DO_SAI_NHIEU_LAN' };
  const kq = await kiemMatKhau(password, user.MatKhauHash);
  if (!kq.dung) {
    const soLan = (Number(user.SoLanSai) || 0) + 1;
    if (soLan >= SO_LAN_SAI_TOI_DA) {
      await run(env, `UPDATE "NguoiDung" SET "SoLanSai" = 0, "KhoaDenLuc" = ?2 WHERE "MaNV" = ?1`, user.MaNV, new Date(Date.now() + PHUT_KHOA_KHI_SAI * 60000).toISOString());
      return { success: false, error: 'TAM_KHOA_DO_SAI_NHIEU_LAN' };
    }
    await run(env, `UPDATE "NguoiDung" SET "SoLanSai" = ?2 WHERE "MaNV" = ?1`, user.MaNV, soLan);
    return { success: false, error: 'SAI_MAT_KHAU' };
  }
  const token = taoToken();
  const lenh = [
    // Đơn phiên đăng nhập (giữ đúng hành vi bản GAS): đăng nhập nơi mới -> phiên cũ bị đá ra.
    env.DB.prepare(`DELETE FROM "Phien" WHERE "MaNV" = ?1`).bind(user.MaNV),
    env.DB.prepare(`INSERT INTO "Phien" ("TokenHash","MaNV","CreatedAt") VALUES (?1,?2,?3)`).bind(await sha256Hex(token), user.MaNV, bayGio()),
    env.DB.prepare(`UPDATE "NguoiDung" SET "SoLanSai" = 0, "KhoaDenLuc" = NULL WHERE "MaNV" = ?1`).bind(user.MaNV),
    lenhNhatKy(env, user.TenDangNhap, 'login', '')
  ];
  if (kq.canNangCap) lenh.push(env.DB.prepare(`UPDATE "NguoiDung" SET "MatKhauHash" = ?2 WHERE "MaNV" = ?1`).bind(user.MaNV, await bamMatKhau(password)));
  await env.DB.batch(lenh);
  const cfg = await docConfig(env);
  return {
    success: true, token,
    user: { maNV: user.MaNV, hoTen: user.HoTen, tenDangNhap: user.TenDangNhap, vaiTro: user.VaiTro },
    companyName: cfg.CompanyName || ''
  };
}

async function getSessionUser(env, token) {
  if (!token || typeof token !== 'string') throw loi('AUTH_FAILED');
  const u = await first(env, `SELECT n.* FROM "Phien" p JOIN "NguoiDung" n ON n."MaNV" = p."MaNV" WHERE p."TokenHash" = ?1`, await sha256Hex(token));
  if (!u || u.TrangThai !== 'Active') throw loi('AUTH_FAILED');
  return u;
}

async function handleLogout(env, token) {
  if (token) await run(env, `DELETE FROM "Phien" WHERE "TokenHash" = ?1`, await sha256Hex(token));
  return { loggedOut: true };
}

async function doiMatKhau(env, user, matKhauCu, matKhauMoi) {
  const found = await first(env, `SELECT * FROM "NguoiDung" WHERE "MaNV" = ?1`, user.MaNV);
  if (!found) throw loi('KHONG_TIM_THAY_NGUOI_DUNG');
  if (!(await kiemMatKhau(matKhauCu, found.MatKhauHash)).dung) throw loi('SAI_MAT_KHAU_CU');
  if (!matKhauMoi || matKhauMoi.length < 6) throw loi('MAT_KHAU_MOI_QUA_NGAN');
  await run(env, `UPDATE "NguoiDung" SET "MatKhauHash" = ?2 WHERE "MaNV" = ?1`, user.MaNV, await bamMatKhau(matKhauMoi));
  return { updated: true };
}

// ================== NGƯỜI DÙNG (ADMIN) ==================
async function getNguoiDungList(env) {
  return all(env, `SELECT "MaNV","HoTen","TenDangNhap","VaiTro","TrangThai","NgayTao" FROM "NguoiDung" ORDER BY rowid`);
}
async function chanMatAdmin(env, maNV) {
  const u = await first(env, `SELECT "VaiTro","TrangThai" FROM "NguoiDung" WHERE "MaNV" = ?1`, maNV);
  if (!u || u.VaiTro !== ROLES.ADMIN || u.TrangThai !== 'Active') return;
  const khac = await first(env, `SELECT COUNT(*) n FROM "NguoiDung" WHERE "VaiTro" = ?1 AND "TrangThai" = 'Active' AND "MaNV" <> ?2`, ROLES.ADMIN, maNV);
  if (!Number(khac.n)) throw loi('CAN_IT_NHAT_1_ADMIN: Đây là Quản trị viên duy nhất đang hoạt động nên không hạ quyền, khoá hay xoá được. Tạo thêm một Quản trị viên khác trước.');
}
async function saveNguoiDung(env, data) {
  data = data || {};
  if (data.VaiTro && !Object.values(ROLES).includes(data.VaiTro)) throw loi('VAI_TRO_KHONG_HOP_LE');
  if (data.MaNV) {
    const existing = await first(env, `SELECT * FROM "NguoiDung" WHERE "MaNV" = ?1`, data.MaNV);
    if (existing) {
      const tenDN = data.TenDangNhap || existing.TenDangNhap;
      if (tenDN !== existing.TenDangNhap && await first(env, `SELECT 1 FROM "NguoiDung" WHERE "TenDangNhap" = ?1`, tenDN)) throw loi('TEN_DANG_NHAP_DA_TON_TAI');
      if (data.MatKhauMoi && data.MatKhauMoi.length < 6) throw loi('Mật khẩu tối thiểu 6 ký tự');
      if (data.VaiTro && data.VaiTro !== ROLES.ADMIN) await chanMatAdmin(env, data.MaNV);
      const hash = data.MatKhauMoi ? await bamMatKhau(data.MatKhauMoi) : existing.MatKhauHash;
      const lenh = [env.DB.prepare(`UPDATE "NguoiDung" SET "HoTen"=?2, "TenDangNhap"=?3, "MatKhauHash"=?4, "VaiTro"=?5 WHERE "MaNV"=?1`)
        .bind(data.MaNV, data.HoTen || existing.HoTen, tenDN, hash, data.VaiTro || existing.VaiTro)];
      if (data.MatKhauMoi) lenh.push(env.DB.prepare(`DELETE FROM "Phien" WHERE "MaNV" = ?1`).bind(data.MaNV)); // đặt lại mật khẩu -> đăng xuất phiên đang mở
      await env.DB.batch(lenh);
      return { updated: true };
    }
  }
  if (!data.TenDangNhap) throw loi('THIEU_TEN_DANG_NHAP');
  if (await first(env, `SELECT 1 FROM "NguoiDung" WHERE "TenDangNhap" = ?1`, data.TenDangNhap)) throw loi('TEN_DANG_NHAP_DA_TON_TAI');
  if (!data.MatKhauMoi || data.MatKhauMoi.length < 6) throw loi('Mật khẩu ban đầu tối thiểu 6 ký tự');
  const maNV = taoId('NV');
  await env.DB.batch(lenhThem(env.DB, 'NguoiDung', [{
    MaNV: maNV, HoTen: data.HoTen, TenDangNhap: data.TenDangNhap, MatKhauHash: await bamMatKhau(data.MatKhauMoi),
    VaiTro: data.VaiTro || ROLES.BANHANG, TrangThai: 'Active', NgayTao: homNayVN(), SoLanSai: 0
  }]));
  return { created: true, maNV };
}
async function khoaMoNguoiDung(env, maNV, trangThai) {
  if (!['Active', 'Locked'].includes(trangThai)) throw loi('TRANG_THAI_KHONG_HOP_LE');
  if (trangThai !== 'Active') await chanMatAdmin(env, maNV);
  const lenh = [env.DB.prepare(`UPDATE "NguoiDung" SET "TrangThai" = ?2 WHERE "MaNV" = ?1`).bind(maNV, trangThai)];
  if (trangThai !== 'Active') lenh.push(env.DB.prepare(`DELETE FROM "Phien" WHERE "MaNV" = ?1`).bind(maNV));
  const kq = await env.DB.batch(lenh);
  if (!kq[0].meta.changes) throw loi('KHONG_TIM_THAY');
  return { updated: true };
}
async function deleteNguoiDung(env, maNV) {
  await chanMatAdmin(env, maNV);
  const kq = await env.DB.batch([
    env.DB.prepare(`DELETE FROM "NguoiDung" WHERE "MaNV" = ?1`).bind(maNV),
    env.DB.prepare(`DELETE FROM "Phien" WHERE "MaNV" = ?1`).bind(maNV)
  ]);
  if (!kq[0].meta.changes) throw loi('KHONG_TIM_THAY');
  return { deleted: true };
}

// ================== SỔ KHO: TỒN KHO & GIÁ VỐN TÍNH TỪ SỔ ==================
// Tồn kho = tổng SoLuongQuyDoi nhập - xuất - sửa chữa - gia công + khách trả - trả nhà cung cấp + điều chỉnh. Chỉ tính cho Loai='HangHoa'.
const SQL_TON_THEO_SO = `ROUND(
    COALESCE((SELECT SUM(c."SoLuongQuyDoi") FROM "NhapKhoCT" c WHERE c."MaHH" = "HangHoa"."MaHH"), 0)
  - COALESCE((SELECT SUM(c."SoLuongQuyDoi") FROM "XuatBanCT" c WHERE c."MaHH" = "HangHoa"."MaHH"), 0)
  - COALESCE((SELECT SUM(c."SoLuongQuyDoi") FROM "SuaChuaCT" c WHERE c."MaHH" = "HangHoa"."MaHH"), 0)
  - COALESCE((SELECT SUM(c."SoLuongQuyDoi") FROM "GiaCongCT" c WHERE c."MaHH" = "HangHoa"."MaHH"), 0)
  + COALESCE((SELECT SUM(CASE c."Loai" WHEN 'TraBan' THEN c."SoLuongQuyDoi" ELSE -c."SoLuongQuyDoi" END) FROM "TraHangCT" c WHERE c."MaHH" = "HangHoa"."MaHH"), 0)
  + COALESCE((SELECT SUM(d."SoLuongQuyDoi") FROM "DieuChinhKho" d WHERE d."MaHH" = "HangHoa"."MaHH"), 0), 4)`;

function lenhTinhLaiTon(db, maHHs) {
  return db.prepare(`UPDATE "HangHoa" SET "TonKho" = CASE WHEN "Loai" = 'HangHoa' THEN ${SQL_TON_THEO_SO} ELSE 0 END
    WHERE "MaHH" IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(maHHs));
}

// Giá vốn bình quân gia quyền liên hoàn, đi lần lượt theo thời gian (Ngay, Timestamp) qua mọi phiếu của mặt hàng.
// Không làm được bằng 1 câu SQL nên tính trong JS, chỉ cho đúng các mặt hàng vừa bị ảnh hưởng.
// opts.ghiGiaVonXuat = true: ghi lại luôn GiaVon (giá vốn/đơn vị chính tại thời điểm bán) trên từng dòng XuatBanCT
// theo đúng thứ tự thời gian — dùng khi sửa lại lịch sử (áp hệ số quy đổi cho dòng cũ, nút "Tính lại tồn kho").
// Lưu phiếu thường KHÔNG bật để không làm đổi giá vốn của các kỳ báo cáo trước.
function apDungSuKienKho(s, e) {
  const q = Number(e.Q) || 0;
  if (e.K === 7) {
    // Trả hàng nhà cung cấp: hàng ra đúng GIÁ ĐÃ MUA, nên giá bình quân của phần còn lại tính lại (nhập rồi trả hết ngay
    // thì giá vốn về y như trước khi nhập). Hết hàng hoặc ra số âm thì giữ giá cũ.
    const tonMoi = s.ton + q, giaTriMoi = s.ton * s.gia + q * (Number(e.TT) || 0);
    if (tonMoi > 1e-9 && giaTriMoi >= 0) s.gia = giaTriMoi / tonMoi;
    s.ton = tonMoi;
    return;
  }
  // K 6 (khách trả): hàng vào lại theo đúng giá vốn lúc bán.
  const laNhapCoGia = (e.K === 1 && q > 0) || ((e.K === 5 || e.K === 6) && q > 0 && e.TT !== null && e.TT !== '');
  if (laNhapCoGia) {
    const donGia = e.K === 1 ? (Number(e.TT) || 0) / q : Number(e.TT) || 0;
    const tonMoi = s.ton + q;
    // Tồn trước đó <= 0 (bán trước khi có phiếu nhập) -> lấy luôn giá nhập mới, tránh công thức bình quân
    // với số âm cho ra giá vốn vô lý (lỗi có ở bản GAS).
    s.gia = s.ton > 0 ? (s.ton * s.gia + q * donGia) / tonMoi : donGia;
    s.ton = tonMoi;
  } else {
    s.ton += q;
  }
}
// Mọi biến động kho của các mặt hàng theo đúng thứ tự tính giá vốn. K: 1 nhập, 2 xuất bán, 3 sửa chữa, 4 gia công,
// 5 điều chỉnh, 6 khách trả, 7 trả nhà cung cấp. TT: tiền hàng (K 1), giá vốn đã ghi trên dòng bán / linh kiện / vật tư (K 2, 3, 4, chỉ để tham chiếu), đơn giá
// theo đơn vị chính (K 5, 6, 7). Goc: ID dòng bán gốc của hàng khách trả.
async function docSuKienKho(env, maHHs) {
  // D1 chỉ cho tối đa 5 SELECT nối bằng UNION trong 1 câu -> hàng trả lại đọc bằng câu riêng rồi trộn vào.
  const j = JSON.stringify(maHHs), db = env.DB;
  const [chinh, tra] = await db.batch([db.prepare(`
    SELECT c."MaHH" AS MaHH, h."Ngay" AS Ngay, h."Timestamp" AS TS, 1 AS K, c."ID" AS ID, c."SoLuongQuyDoi" AS Q, c."ThanhTien" AS TT, h."IDPhieu" AS Phieu, h."SoCT" AS SoCT, h."TenNCC" AS DoiTac
      FROM "NhapKhoCT" c JOIN "NhapKho" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT c."MaHH", h."Ngay", h."Timestamp", 2, c."ID", -c."SoLuongQuyDoi", c."GiaVon", h."IDPhieu", h."SoCT", h."TenKH"
      FROM "XuatBanCT" c JOIN "XuatBan" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT c."MaHH", h."Ngay", h."Timestamp", 3, c."ID", -c."SoLuongQuyDoi", c."GiaVon", h."IDPhieu", h."SoCT", h."TenKH"
      FROM "SuaChuaCT" c JOIN "SuaChua" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT c."MaHH", h."Ngay", h."Timestamp", 4, c."ID", -c."SoLuongQuyDoi", c."GiaVon", h."IDPhieu", h."SoCT", h."TenDoiTac"
      FROM "GiaCongCT" c JOIN "GiaCong" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT d."MaHH", d."Ngay", d."Timestamp", 5, d."ID", d."SoLuongQuyDoi", d."DonGiaQuyDoi", d."IDPhieu", (SELECT k."SoCT" FROM "KiemKe" k WHERE k."IDPhieu" = d."IDPhieu"), d."LyDo"
      FROM "DieuChinhKho" d WHERE d."MaHH" IN (SELECT value FROM json_each(?1))
    ORDER BY MaHH, Ngay, TS, K, ID`).bind(j), db.prepare(`
    SELECT c."MaHH" AS MaHH, h."Ngay" AS Ngay, h."Timestamp" AS TS, CASE h."Loai" WHEN 'TraBan' THEN 6 ELSE 7 END AS K, c."ID" AS ID,
        CASE h."Loai" WHEN 'TraBan' THEN c."SoLuongQuyDoi" ELSE -c."SoLuongQuyDoi" END AS Q,
        CASE h."Loai" WHEN 'TraBan' THEN NULLIF(c."GiaVon",0) ELSE c."ThanhTien" / NULLIF(c."SoLuongQuyDoi",0) END AS TT,
        h."IDPhieu" AS Phieu, h."SoCT" AS SoCT, h."TenDoiTac" AS DoiTac, c."IDCTGoc" AS Goc
      FROM "TraHangCT" c JOIN "TraHang" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" IN (SELECT value FROM json_each(?1))
    ORDER BY MaHH, Ngay, TS, K, ID`).bind(j)]);
  const a = chinh.results, b = tra.results;
  if (!b.length) return a;
  const ss = (x, y) => (x < y ? -1 : x > y ? 1 : 0), chu = v => String(v === null || v === undefined ? '' : v);
  const so = (x, y) => ss(x.MaHH, y.MaHH) || ss(chu(x.Ngay), chu(y.Ngay)) || ss(chu(x.TS), chu(y.TS)) || x.K - y.K || x.ID - y.ID;
  const kq = []; let i = 0;
  for (const e of b) { while (i < a.length && so(a[i], e) <= 0) kq.push(a[i++]); kq.push(e); }
  while (i < a.length) kq.push(a[i++]);
  return kq;
}
async function tinhLaiGiaVon(env, maHHs, opts) {
  maHHs = duyNhat(maHHs);
  if (!maHHs.length) return { soSuKien: {} };
  const j = JSON.stringify(maHHs);
  const loaiRows = await allRaw(env, `SELECT "MaHH","Loai" FROM "HangHoa" WHERE "MaHH" IN (SELECT value FROM json_each(?1))`, j);
  const trangThai = {};
  loaiRows.forEach(h => { if (h.Loai === 'HangHoa') trangThai[h.MaHH] = { ton: 0, gia: 0, n: 0 }; });
  const dsHH = Object.keys(trangThai);
  if (!dsHH.length) return { soSuKien: {} };
  const suKien = await docSuKienKho(env, dsHH);
  // Ghi lại giá vốn lịch sử thì KHÔNG đụng dòng thuộc kỳ đã khoá sổ (lợi nhuận kỳ đó đã chốt).
  const ghi = !!(opts && opts.ghiGiaVonXuat), khoa = ghi ? await docNgayKhoa(env) : '';
  const giaVonXuat = {}, giaVonTra = {}, giaCuaDongBan = {}, giaVonSC = {}, giaVonGC = {};
  const buVatTu = !!(opts && opts.buVatTu);
  for (const e of suKien) {
    const s = trangThai[e.MaHH]; if (!s) continue;
    s.n++;
    if (ghi && e.K === 2) {
      const daKhoa = thuocKyKhoa(e.Ngay, khoa);
      const gia = giaCuaDongBan[e.ID] = daKhoa ? Number(e.TT) || 0 : Math.round(s.gia);
      if (!daKhoa) giaVonXuat[String(e.ID)] = gia;
    } else if ((e.K === 3 || e.K === 4) && ((ghi && !thuocKyKhoa(e.Ngay, khoa)) || (buVatTu && (e.TT === null || e.TT === '')))) {
      (e.K === 3 ? giaVonSC : giaVonGC)[String(e.ID)] = Math.round(s.gia);
    } else if (ghi && e.K === 6 && giaCuaDongBan[e.Goc] !== undefined && !thuocKyKhoa(e.Ngay, khoa)) {
      e.TT = giaCuaDongBan[e.Goc] || null; // hàng trả đi theo giá vốn vừa sửa của dòng bán gốc
      giaVonTra[String(e.ID)] = giaCuaDongBan[e.Goc];
    }
    apDungSuKienKho(s, e);
  }
  const giaMoi = {}; const soSuKien = {};
  for (const ma of dsHH) { giaMoi[ma] = Math.round(trangThai[ma].gia); soSuKien[ma] = trangThai[ma].n; }
  await run(env, `UPDATE "HangHoa" SET "GiaVonTB" = (SELECT value FROM json_each(?1) WHERE key = "HangHoa"."MaHH")
    WHERE "MaHH" IN (SELECT key FROM json_each(?1))`, JSON.stringify(giaMoi));
  for (const [bang, gia] of [['XuatBanCT', giaVonXuat], ['TraHangCT', giaVonTra], ['SuaChuaCT', giaVonSC], ['GiaCongCT', giaVonGC]]) {
    if (!Object.keys(gia).length) continue;
    await run(env, `UPDATE "${bang}" SET "GiaVon" = (SELECT value FROM json_each(?1) WHERE key = CAST("${bang}"."ID" AS TEXT))
      WHERE "ID" IN (SELECT CAST(key AS INTEGER) FROM json_each(?1))`, JSON.stringify(gia));
  }
  return { giaMoi, soSuKien };
}

async function docTonKho(env, maHHs) {
  maHHs = duyNhat(maHHs);
  if (!maHHs.length) return {};
  const rows = await allRaw(env, `SELECT "MaHH","TonKho","GiaVonTB" FROM "HangHoa" WHERE "Loai" = 'HangHoa' AND "MaHH" IN (SELECT value FROM json_each(?1))`, JSON.stringify(maHHs));
  const out = {}; rows.forEach(r => { out[r.MaHH] = { TonKho: Number(r.TonKho) || 0, GiaVonTB: Number(r.GiaVonTB) || 0 }; });
  return out;
}

async function layHangHoaMap(env, maHHs) {
  maHHs = duyNhat(maHHs);
  if (!maHHs.length) return {};
  const rows = await allRaw(env, `SELECT * FROM "HangHoa" WHERE "MaHH" IN (SELECT value FROM json_each(?1))`, JSON.stringify(maHHs));
  const m = {}; rows.forEach(h => { m[h.MaHH] = h; }); return m;
}

// 1 dòng chi tiết phiếu, kèm hệ số quy đổi CHỤP LẠI tại thời điểm ghi (đổi hệ số trong danh mục sau này
// không làm sai lịch sử). Nhập theo đơn vị lớn (DonViDaChon='nhap', VD Cuộn) -> SoLuongQuyDoi = SL x hệ số.
function lapDongCT(it, hh) {
  const heSo = (it.DonViDaChon === 'nhap' && hh && Number(hh.HeSoQuyDoi) > 0) ? Number(hh.HeSoQuyDoi) : 1;
  const soLuong = Number(it.SoLuong) || 0;
  const donGia = Number(it.DonGia) || 0;
  const thanhTien = Math.round(soLuong * donGia * 1e4) / 1e4; // bỏ đuôi số lẻ của máy tính (3 x 94.444,33… phải ra đúng 283.333), khỏi sinh nợ lẻ
  const tienThue = tinhTienThue(thanhTien, it.ThueSuat);
  return {
    MaHH: it.MaHH || '', TenHH: it.TenHH || (hh ? hh.TenHH : '') || '', SoLuong: soLuong, DonGia: donGia,
    ThanhTien: thanhTien, ThueSuat: it.ThueSuat ? String(it.ThueSuat) : '0', TienThue: tienThue,
    ThanhTienSauThue: thanhTien + tienThue, DVT: it.DVT || '', HeSoQuyDoi: heSo, SoLuongQuyDoi: soLuong * heSo
  };
}

function kiemTraTon(dong, hhMap, choPhepAm) {
  if (choPhepAm) return;
  const can = {};
  dong.forEach(d => { const hh = hhMap[d.MaHH]; if (hh && hh.Loai === 'HangHoa') can[d.MaHH] = (can[d.MaHH] || 0) + d.SoLuongQuyDoi; });
  for (const ma of Object.keys(can)) {
    const hh = hhMap[ma];
    if ((Number(hh.TonKho) || 0) < can[ma] - 1e-9) throw loi(`KHONG_DU_TON_KHO: ${hh.TenHH} chỉ còn ${Number(hh.TonKho) || 0} ${hh.DVT || ''}`);
  }
}

// Giá vốn bình quân của mặt hàng TẠI thời điểm (ngay, ts), không tính chính phiếu đang sửa.
async function giaVonTaiThoiDiem(env, maHHs, ngay, ts, idPhieu) {
  maHHs = duyNhat(maHHs);
  if (!maHHs.length) return {};
  const tt = {};
  for (const e of await docSuKienKho(env, maHHs)) {
    if (e.Phieu === idPhieu) continue;
    const n = String(e.Ngay || '');
    if (n > ngay || (n === ngay && String(e.TS || '') > String(ts || ''))) continue;
    apDungSuKienKho(tt[e.MaHH] = tt[e.MaHH] || { ton: 0, gia: 0 }, e);
  }
  const kq = {};
  Object.keys(tt).forEach(ma => { if (tt[ma].gia > 0) kq[ma] = Math.round(tt[ma].gia); });
  return kq;
}
// Sửa phiếu: mặt hàng đã có trên phiếu và không đổi ngày thì GIỮ giá vốn cũ (sửa ghi chú hay đơn giá không được làm đổi lãi);
// mặt hàng mới thêm, hoặc đổi ngày phiếu, thì lấy giá vốn tại ngày đó.
async function giuGiaVon(env, phieuCu, ngayMoi, ctCu, dong, hhMap) {
  const cu = {};
  ctCu.forEach(r => {
    const g = Number(r.GiaVon) || 0, q = Math.abs(Number(r.SoLuongQuyDoi) || (Number(r.SoLuong) || 0) * (Number(r.HeSoQuyDoi) || 1));
    if (g > 0 && q > 0) { const x = cu[r.MaHH] = cu[r.MaHH] || { q: 0, t: 0 }; x.q += q; x.t += q * g; }
  });
  const ngay = String(ngayMoi || '').slice(0, 10), cungNgay = ngay === String(phieuCu.Ngay || '').slice(0, 10);
  const giaCu = ma => (cungNgay && cu[ma] ? Math.round(cu[ma].t / cu[ma].q) : undefined);
  const theoSo = await giaVonTaiThoiDiem(env, dong.filter(d => giaCu(d.MaHH) === undefined && hhMap[d.MaHH] && hhMap[d.MaHH].Loai === 'HangHoa').map(d => d.MaHH), ngay, phieuCu.Timestamp, phieuCu.IDPhieu);
  return dong.map(d => ({ ...d, GiaVon: giaCu(d.MaHH) ?? theoSo[d.MaHH] ?? (hhMap[d.MaHH] ? Number(hhMap[d.MaHH].GiaVonTB) || 0 : 0) }));
}

// Kiểm tồn trong JS xong vẫn có thể có phiếu khác ghi chen vào (2 máy cùng bán món cuối). Kiểm lại NGAY TRONG giao dịch ghi:
// còn mặt hàng nào của phiếu bị âm thì chèn trùng khoá để huỷ cả giao dịch.
async function ghiCoKiemTon(env, lenh, dong, choPhepAm) {
  const maHHs = choPhepAm ? [] : duyNhat(dong.filter(d => d.SoLuongQuyDoi > 0).map(d => d.MaHH));
  if (!maHHs.length) return env.DB.batch(lenh);
  const db = env.DB, khoa = 'ton:' + crypto.randomUUID();
  try {
    return await db.batch([...lenh,
      db.prepare(`INSERT INTO "GuiMotLan" ("Khoa","Timestamp") VALUES (?1, ?2)`).bind(khoa, bayGio()),
      db.prepare(`INSERT INTO "GuiMotLan" ("Khoa") SELECT ?1 WHERE EXISTS (SELECT 1 FROM "HangHoa" WHERE "MaHH" IN (SELECT value FROM json_each(?2)) AND "Loai" = 'HangHoa' AND "TonKho" < -0.00001)`).bind(khoa, JSON.stringify(maHHs)),
      db.prepare(`DELETE FROM "GuiMotLan" WHERE "Khoa" = ?1`).bind(khoa)]);
  } catch (e) {
    if (/GuiMotLan/.test(String(e.message))) throw loi('KHONG_DU_TON_KHO: hàng vừa được người khác xuất, không còn đủ. Tải lại trang để xem tồn mới.');
    throw e;
  }
}

// Sau khi batch ghi xong: tính lại giá vốn + đọc tồn mới cho giao diện gộp tại chỗ (tonKhoCapNhat)
async function sauKhiGhiKho(env, maHHs) {
  await tinhLaiGiaVon(env, maHHs);
  return docTonKho(env, maHHs);
}

// ================== DANH MỤC ==================
const getHangHoaList = env => all(env, `SELECT * FROM "HangHoa" ORDER BY rowid`);
const getNhaCungCapList = env => all(env, `SELECT * FROM "NhaCungCap" ORDER BY rowid`);
const getKhachHangList = env => all(env, `SELECT * FROM "KhachHang" ORDER BY rowid`);

// Số tháng bảo hành: trống = chưa khai; 0 = không bảo hành.
function soThangBH(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 600) throw loi('SO_KHONG_HOP_LE: số tháng bảo hành từ 0 đến 600');
  return Math.round(n);
}
// Số máy + số tháng bảo hành chụp theo từng dòng bán (đổi danh mục sau này không đổi cam kết đã bán).
const baoHanhDong = (it, hh) => ({ SoSerial: String(it.SoSerial || '').trim().slice(0, 200) || null,
  BaoHanhThang: soThangBH(it.BaoHanhThang === undefined || it.BaoHanhThang === '' ? (hh ? hh.BaoHanhThang : null) : it.BaoHanhThang) });

async function saveHangHoa(env, data) {
  data = data || {};
  if (data.MaHH) {
    const existing = await first(env, `SELECT * FROM "HangHoa" WHERE "MaHH" = ?1`, data.MaHH);
    if (existing) {
      if (existing.Loai !== data.Loai) {
        // Đổi Hàng hoá <-> Dịch vụ làm tồn kho mọi kỳ tính lại -> không cho khi đã có phát sinh trong kỳ khoá sổ.
        const khoa = await docNgayKhoa(env);
        if (khoa && (await docSuKienKho(env, [data.MaHH])).some(e => thuocKyKhoa(e.Ngay, khoa))) throw loiKhoaSo(khoa, 'không đổi được loại Hàng hoá / Dịch vụ của mặt hàng đã có phiếu trong kỳ này');
      }
      const hangHoa = {
        ...existing, TenHH: data.TenHH, Loai: data.Loai, DVT: data.DVT, GiaBan: Number(data.GiaBan) || 0,
        TonKhoToiThieu: Number(data.TonKhoToiThieu) || 0, GhiChu: data.GhiChu || '', DVTNhap: data.DVTNhap || '',
        HeSoQuyDoi: Number(data.HeSoQuyDoi) || 0,
        BaoHanhThang: data.BaoHanhThang === undefined ? existing.BaoHanhThang : soThangBH(data.BaoHanhThang)
      };
      const lenh = [env.DB.prepare(`UPDATE "HangHoa" SET "TenHH"=?2,"Loai"=?3,"DVT"=?4,"GiaBan"=?5,"TonKhoToiThieu"=?6,"GhiChu"=?7,"DVTNhap"=?8,"HeSoQuyDoi"=?9,"BaoHanhThang"=?10 WHERE "MaHH"=?1`)
        .bind(data.MaHH, giaTriCot('HangHoa', 'TenHH', hangHoa.TenHH), giaTriCot('HangHoa', 'Loai', hangHoa.Loai), giaTriCot('HangHoa', 'DVT', hangHoa.DVT),
          hangHoa.GiaBan, hangHoa.TonKhoToiThieu, hangHoa.GhiChu, hangHoa.DVTNhap, hangHoa.HeSoQuyDoi, giaTriCot('HangHoa', 'BaoHanhThang', hangHoa.BaoHanhThang))];
      const doiLoai = existing.Loai !== data.Loai;
      if (doiLoai) lenh.push(lenhTinhLaiTon(env.DB, [data.MaHH])); // đổi Hàng hoá <-> Dịch vụ -> tồn tính lại ngay theo sổ
      await env.DB.batch(lenh);
      if (doiLoai) await tinhLaiGiaVon(env, [data.MaHH]);
      const moi = await first(env, `SELECT * FROM "HangHoa" WHERE "MaHH" = ?1`, data.MaHH);
      return { updated: true, maHH: data.MaHH, hangHoa: chuanHoaDong(moi) };
    }
  }
  const maHH = data.MaHH || taoId('HH');
  const hangHoa = {
    MaHH: maHH, TenHH: data.TenHH, Loai: data.Loai, DVT: data.DVT, GiaVonTB: 0, GiaBan: Number(data.GiaBan) || 0, TonKho: 0,
    TonKhoToiThieu: Number(data.TonKhoToiThieu) || 0, GhiChu: data.GhiChu || '', NgayTao: homNayVN(),
    DVTNhap: data.DVTNhap || '', HeSoQuyDoi: Number(data.HeSoQuyDoi) || 0, BaoHanhThang: soThangBH(data.BaoHanhThang)
  };
  await env.DB.batch(lenhThem(env.DB, 'HangHoa', [hangHoa]));
  return { created: true, maHH, hangHoa: chuanHoaDong(hangHoa) };
}

async function tinhLaiTonKho(env, maHH) {
  const hh = await first(env, `SELECT "MaHH" FROM "HangHoa" WHERE "MaHH" = ?1`, maHH);
  if (!hh) throw loi('KHONG_TIM_THAY_HANG_HOA');
  await env.DB.batch([lenhTinhLaiTon(env.DB, [maHH])]);
  const { giaMoi, soSuKien } = await tinhLaiGiaVon(env, [maHH], { ghiGiaVonXuat: true });
  const moi = await first(env, `SELECT "TonKho","GiaVonTB" FROM "HangHoa" WHERE "MaHH" = ?1`, maHH);
  return { maHH, tonKhoMoi: Number(moi.TonKho) || 0, giaVonMoi: Number(moi.GiaVonTB) || 0, soSuKien: (soSuKien && soSuKien[maHH]) || 0, _giaMoi: giaMoi };
}

// ===== ÁP ĐƠN VỊ / HỆ SỐ QUY ĐỔI CHO DÒNG PHIẾU CŨ =====
// Dòng phiếu chụp hệ số tại lúc ghi. Nếu lúc đó mặt hàng chưa khai "Đơn vị nhập lớn" (VD nhập BKMV 1 Cuộn khi
// danh mục chưa có hệ số) thì dòng bị lưu 1 Cuộn = 1 đơn vị chính. Công cụ này cho admin chọn lại đơn vị từng dòng.
const BANG_CT = {
  NhapKhoCT: { h: 'NhapKho', so: 'SoHDMuaVao', ten: 'Nhập kho' },
  XuatBanCT: { h: 'XuatBan', so: 'SoHDDT', ten: 'Xuất bán' },
  SuaChuaCT: { h: 'SuaChua', so: 'SoHDDT', ten: 'Sửa chữa' },
  GiaCongCT: { h: 'GiaCong', so: 'SoHDDT', ten: 'Gia công' }
};
async function getDongTheoDonVi(env, maHH) {
  const hh = await first(env, `SELECT * FROM "HangHoa" WHERE "MaHH" = ?1`, maHH);
  if (!hh) throw loi('KHONG_TIM_THAY_HANG_HOA');
  const sql = Object.entries(BANG_CT).map(([ct, b]) =>
    `SELECT '${ct}' AS Bang, c."ID" AS ID, c."IDPhieu" AS IDPhieu, h."Ngay" AS Ngay, h."${b.so}" AS SoHD, c."SoLuong" AS SoLuong,
       c."DonGia" AS DonGia, c."ThanhTien" AS ThanhTien, c."DVT" AS DVT, c."HeSoQuyDoi" AS HeSoQuyDoi, c."SoLuongQuyDoi" AS SoLuongQuyDoi
     FROM "${ct}" c JOIN "${b.h}" h ON h."IDPhieu" = c."IDPhieu" WHERE c."MaHH" = ?1`).join(' UNION ALL ') + ' ORDER BY Ngay, ID';
  const rows = await allRaw(env, sql, maHH);
  return { hangHoa: chuanHoaDong(hh), dong: rows.map(r => ({ ...chuanHoaDong(r), TenBang: BANG_CT[r.Bang].ten })) };
}
async function apDungDonViDongCu(env, maHH, dong) {
  const hh = await first(env, `SELECT * FROM "HangHoa" WHERE "MaHH" = ?1`, maHH);
  if (!hh) throw loi('KHONG_TIM_THAY_HANG_HOA');
  const heSo = Number(hh.HeSoQuyDoi) || 0;
  if (!hh.DVTNhap || !(heSo > 0)) throw loi('CHUA_KHAI_HE_SO: mặt hàng chưa có "Đơn vị nhập lớn" và hệ số quy đổi — khai trong danh mục rồi lưu trước');
  if (!Array.isArray(dong) || !dong.length) throw loi('KHONG_CO_DU_LIEU');
  const nhom = {};
  for (const d of dong) {
    if (!BANG_CT[d.Bang]) throw loi('BANG_KHONG_HOP_LE');
    const id = Number(d.ID); if (!Number.isInteger(id)) throw loi('ID_KHONG_HOP_LE');
    const k = d.Bang + '|' + (d.DonVi === 'nhap' ? 'nhap' : 'goc');
    (nhom[k] = nhom[k] || []).push(id);
  }
  const khoa = await docNgayKhoa(env);
  if (khoa) {
    for (const [k, ids] of Object.entries(nhom)) {
      const [bang, dv] = k.split('|');
      const dinh = await first(env, `SELECT h."Ngay" ngay FROM "${bang}" c JOIN "${BANG_CT[bang].h}" h ON h."IDPhieu" = c."IDPhieu"
        WHERE c."MaHH" = ?1 AND c."ID" IN (SELECT value FROM json_each(?2)) AND substr(h."Ngay",1,10) <= ?3 AND COALESCE(c."HeSoQuyDoi",1) <> ?4 LIMIT 1`, maHH, JSON.stringify(ids), khoa, dv === 'nhap' ? heSo : 1);
      if (dinh) throw loiKhoaSo(khoa, `không đổi được đơn vị của dòng phiếu ngày ${ngayVN(dinh.ngay)}`);
    }
  }
  const lenh = Object.entries(nhom).map(([k, ids]) => {
    const [bang, dv] = k.split('|');
    const hs = dv === 'nhap' ? heSo : 1, dvt = dv === 'nhap' ? hh.DVTNhap : (hh.DVT || '');
    return env.DB.prepare(`UPDATE "${bang}" SET "HeSoQuyDoi" = ?2, "SoLuongQuyDoi" = CASE WHEN "SoLuongQuyDoi" = 0 THEN 0 ELSE "SoLuong" * ?2 END, "DVT" = ?3
      WHERE "MaHH" = ?1 AND "ID" IN (SELECT value FROM json_each(?4))`).bind(maHH, hs, dvt, JSON.stringify(ids));
  });
  const soLenhPhieu = lenh.length;
  // Dòng trả hàng đi theo đơn vị của dòng gốc.
  Object.values(LOAI_TRA).forEach(l => lenh.push(env.DB.prepare(`UPDATE "TraHangCT" SET ("HeSoQuyDoi","SoLuongQuyDoi","DVT") =
      (SELECT g."HeSoQuyDoi", ROUND("TraHangCT"."SoLuong" * g."HeSoQuyDoi", 4), g."DVT" FROM "${l.ct}" g WHERE g."ID" = "TraHangCT"."IDCTGoc")
    WHERE "MaHH" = ?1 AND "Loai" = ?2 AND EXISTS (SELECT 1 FROM "${l.ct}" g WHERE g."ID" = "TraHangCT"."IDCTGoc" AND g."HeSoQuyDoi" > 0)`).bind(maHH, l.loai)));
  lenh.push(lenhTinhLaiTon(env.DB, [maHH]));
  const kq = await env.DB.batch(lenh);
  const soDong = kq.slice(0, soLenhPhieu).reduce((t, r) => t + (r.meta.changes || 0), 0);
  await tinhLaiGiaVon(env, [maHH], { ghiGiaVonXuat: true });
  const moi = await first(env, `SELECT * FROM "HangHoa" WHERE "MaHH" = ?1`, maHH);
  return { soDongCapNhat: soDong, hangHoa: chuanHoaDong(moi), tonKhoMoi: Number(moi.TonKho) || 0, giaVonMoi: Number(moi.GiaVonTB) || 0 };
}

// Không cho xoá mặt hàng / đối tác khỏi danh mục khi còn phiếu trỏ tới — trước đây xoá được, phiếu vẫn còn nên
// hàng "biến mất" khỏi kho nhưng vẫn nằm trong sổ (VD Dây đeo thẻ 28/09/2026). Muốn xoá phải xoá hết phiếu trước.
const NOI_DUNG_THAM_CHIEU = {
  HangHoa: [['NhapKhoCT', 'MaHH', 'phiếu nhập'], ['XuatBanCT', 'MaHH', 'phiếu bán'], ['SuaChuaCT', 'MaHH', 'phiếu sửa chữa'],
    ['GiaCongCT', 'MaHH', 'phiếu gia công'], ['DieuChinhKho', 'MaHH', 'lần điều chỉnh kho'], ['BaoGiaCT', 'MaHH', 'dòng báo giá']],
  NhaCungCap: [['NhapKho', 'MaNCC', 'phiếu nhập'], ['GiaCong', 'MaDoiTac', 'phiếu gia công']],
  KhachHang: [['XuatBan', 'MaKH', 'phiếu bán'], ['SuaChua', 'MaKH', 'phiếu sửa chữa'], ['GiaCong', 'MaDoiTac', 'phiếu gia công'], ['BaoGia', 'MaKH', 'báo giá']]
};
const GOC_UNG_TRUOC = { KhachHang: 'UngTruoc:KH:', NhaCungCap: 'UngTruoc:NCC:' };
async function xoaDanhMucAnToan(env, bang, field, value) {
  if (!value) throw loi('KHONG_TIM_THAY');
  if (GOC_UNG_TRUOC[bang]) {
    const u = await first(env, `SELECT COUNT(*) n FROM "SoQuy" WHERE "NguonGoc" = ?1`, GOC_UNG_TRUOC[bang] + value);
    if (Number(u.n)) throw loi('DANG_DUOC_SU_DUNG: Không xoá được — đối tác này còn khoản tiền ứng trước trong Sổ quỹ.');
  }
  const ds = NOI_DUNG_THAM_CHIEU[bang];
  const r = await env.DB.batch(ds.map(([b, cot]) => env.DB.prepare(`SELECT COUNT(*) n FROM "${b}" WHERE "${cot}" = ?1`).bind(value)));
  const conDung = ds.map(([, , ten], i) => ({ ten, n: Number(r[i].results[0].n) || 0 })).filter(x => x.n > 0);
  if (conDung.length) {
    const tong = conDung.reduce((s, x) => s + x.n, 0);
    throw loi(`DANG_DUOC_SU_DUNG: Không xoá được — mục này còn ${tong} ${bang === 'HangHoa' ? 'dòng phiếu' : 'phiếu'} (${conDung.map(x => x.n + ' ' + x.ten).join(', ')}). Xoá hoặc sửa các phiếu đó trước.`);
  }
  return deleteRowByField(env, bang, field, value);
}

async function deleteRowByField(env, bang, field, value) {
  const kq = await run(env, `DELETE FROM "${bang}" WHERE "${field}" = ?1`, value);
  if (!kq.meta.changes) throw loi('KHONG_TIM_THAY');
  return { deleted: true };
}

async function saveDoiTac(env, bang, idField, prefix, data) {
  data = data || {};
  const tenField = bang === 'KhachHang' ? 'TenKH' : 'TenNCC';
  const ten = data.TenNCC || data.TenKH;
  // Số ngày nợ (trống = theo mức chung), hạn mức nợ (trống = không giới hạn, chỉ khách hàng).
  const soHoacTrong = (v, ten2, max) => { if (v === '' || v === null || v === undefined) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > max) throw loi(`SO_KHONG_HOP_LE: ${ten2}`); return Math.round(n); };
  const them = {};
  if ('SoNgayNo' in data) them.SoNgayNo = soHoacTrong(data.SoNgayNo, 'số ngày nợ từ 0 đến 999', 999);
  if (bang === 'KhachHang' && 'HanMucNo' in data) them.HanMucNo = soHoacTrong(data.HanMucNo, 'hạn mức nợ', 1e13);
  // Hai khách / hai nhà cung cấp cùng MST thường là nhập trùng: báo để người dùng xác nhận (chi nhánh có đuôi -001 là MST khác).
  const mst = chuanHoaMST(data.MST);
  if (mst && !data.choPhepTrungMST) {
    const cu = data[idField] ? await first(env, `SELECT "MST" FROM "${bang}" WHERE "${idField}" = ?1`, data[idField]) : null;
    if (!cu || chuanHoaMST(cu.MST) !== mst) {
      const trung = (await allRaw(env, `SELECT "${idField}" id, "${tenField}" ten, "MST" FROM "${bang}" WHERE COALESCE("MST",'') <> ''`)).find(x => x.id !== data[idField] && chuanHoaMST(x.MST) === mst);
      if (trung) throw loi(`TRUNG_MST: MST ${data.MST} đã có ở ${bang === 'KhachHang' ? 'khách hàng' : 'nhà cung cấp'} "${trung.ten}".`);
    }
  }
  if (data[idField]) {
    if (!String(ten || '').trim()) throw loi('THIEU_TEN: nhập tên đối tác');
    const cot = Object.keys(them);
    const kq = await run(env, `UPDATE "${bang}" SET "${tenField}"=?2,"MST"=?3,"DiaChi"=?4,"SDT"=?5,"Email"=?6,"GhiChu"=?7${cot.map((c, i) => `,"${c}"=?${8 + i}`).join('')} WHERE "${idField}"=?1`,
      data[idField], ten || '', String(data.MST || ''), data.DiaChi || '', String(data.SDT || ''), data.Email || '', data.GhiChu || '', ...cot.map(c => them[c]));
    if (kq.meta.changes) return { updated: true, id: data[idField] };
  }
  const id = taoId(prefix);
  await env.DB.batch(lenhThem(env.DB, bang, [{ [idField]: id, [tenField]: ten, MST: data.MST || '', DiaChi: data.DiaChi || '', SDT: data.SDT || '', Email: data.Email || '', GhiChu: data.GhiChu || '', ...them }]));
  return { created: true, id };
}

// ================== DANH SÁCH PHIẾU (200 gần nhất + phiếu còn dang dở) ==================
const DIEU_KIEN_DANG_DO = {
  NhapKho: `COALESCE("TongTien",0) > COALESCE("DaTra",0) OR COALESCE("TienTraLai",0) > 0`,
  XuatBan: `COALESCE("TrangThaiHD",'') <> 'DaXuat' OR COALESCE("TongTien",0) > COALESCE("DaThu",0) OR COALESCE("TienTraLai",0) > 0`,
  SuaChua: `COALESCE("TrangThai",'') NOT IN ('HoanThanh','DaGiaoTra','Huy') OR COALESCE("TrangThaiHD",'') <> 'DaXuat' OR COALESCE("TongTien",0) > COALESCE("DaThu",0)`,
  GiaCong: `COALESCE("TrangThai",'') <> 'HoanThanh' OR COALESCE("TrangThaiHD",'') <> 'DaXuat' OR COALESCE("ChiPhiGiaCong",0) > COALESCE("DaThu",0) OR COALESCE("ChiPhiGiaCong",0) > COALESCE("DaTra",0)`
};
async function layDanhSachGanDay(env, bang, gioiHan) {
  const n = Number(gioiHan) || 0;
  if (!n) return all(env, `SELECT * FROM "${bang}" ORDER BY "Timestamp" DESC, rowid DESC`);
  return all(env, `SELECT * FROM "${bang}" WHERE "IDPhieu" IN (SELECT "IDPhieu" FROM "${bang}" ORDER BY "Timestamp" DESC, rowid DESC LIMIT ?1)
    OR (${DIEU_KIEN_DANG_DO[bang]}) ORDER BY "Timestamp" DESC, rowid DESC`, n);
}
async function getPhieuDetail(env, bangCT, idPhieu) {
  return { items: await all(env, `SELECT * FROM "${bangCT}" WHERE "IDPhieu" = ?1 ORDER BY "ID"`, idPhieu) };
}

// Phiếu nhập tay ghi Số HĐ mua vào đã có phiếu khác của cùng nhà cung cấp, cùng năm (VD đã nhập từ bảng kê BKMV)
// -> báo lỗi HOA_DON_DA_NHAP để người dùng xác nhận; gửi lại kèm choPhepTrungSoHD nếu chắc chắn là hoá đơn khác.
async function kiemTraTrungHoaDonNhap(env, data, boQua) {
  const so = chuanHoaSoHD(data.SoHDMuaVao);
  if (!so || !data.MaNCC) return;
  const ncc = await first(env, `SELECT "MST" FROM "NhaCungCap" WHERE "MaNCC" = ?1`, data.MaNCC);
  const mst = ncc ? chuanHoaMST(ncc.MST) : '';
  const nam = String(data.Ngay || homNayVN()).slice(0, 4);
  const ds = await all(env, `SELECT n."IDPhieu", n."Ngay", n."SoHDMuaVao", n."MaNCC", c."MST" FROM "NhapKho" n LEFT JOIN "NhaCungCap" c ON c."MaNCC" = n."MaNCC"
    WHERE ${SQL_SO_HD_CHUAN('n."SoHDMuaVao"')} = ?1 AND substr(n."Ngay",1,4) = ?2`, so.replace(/^0+/, ''), nam);
  const trung = ds.find(r => r.IDPhieu !== boQua && chuanHoaSoHD(r.SoHDMuaVao) === so && (r.MaNCC === data.MaNCC || (mst && chuanHoaMST(r.MST) === mst)));
  if (trung) throw loi(`HOA_DON_DA_NHAP: Hoá đơn số ${data.SoHDMuaVao} của nhà cung cấp này đã có phiếu nhập ${trung.IDPhieu} (ngày ${trung.Ngay}, ghi số HĐ "${trung.SoHDMuaVao}"). Nhập thêm sẽ cộng tồn kho 2 lần.`);
}

// ================== LƯU PHIẾU (mỗi phiếu = 1 giao dịch) ==================
// Hạn thanh toán riêng của phiếu; để trống = ngày phiếu + số ngày nợ của đối tác (xem taoTinhHan).
function kiemHan(han, ngayPhieu) {
  if (!han) return null;
  kiemNgayXa(han, 'hạn thanh toán');
  if (han < String(ngayPhieu || '').slice(0, 10)) throw loi('NGAY_KHONG_HOP_LE: hạn thanh toán phải từ ngày lập phiếu trở đi');
  return han;
}
async function luuPhieuNhap(env, data, user) {
  data = data || {};
  const items = data.items || [];
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  kiemNgayChungTu(data.Ngay || homNayVN());
  await chanKhoaSo(env, data.Ngay || homNayVN());
  if (!data.choPhepTrungSoHD) await kiemTraTrungHoaDonNhap(env, data);
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  const dong = items.map(it => lapDongCT(it, hhMap[it.MaHH]));
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const tongTien = tongTienTruocThue + tongTienThue;
  const idPhieu = taoId('NK');
  const phieu = {
    IDPhieu: idPhieu, Ngay: data.Ngay || homNayVN(), MaNCC: data.MaNCC || '', TenNCC: data.TenNCC || '',
    SoHDMuaVao: data.SoHDMuaVao || '', GhiChu: data.GhiChu || '',
    TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTien,
    DaTra: 0, NguoiTao: user.TenDangNhap, Timestamp: bayGio(), HanThanhToan: kiemHan(data.HanThanhToan, data.Ngay || homNayVN())
  };
  const maHHs = duyNhat(dong.map(d => d.MaHH));
  await env.DB.batch([
    ...lenhThem(env.DB, 'NhapKho', [phieu]), ...lenhDanhSo(env, 'NhapKho', [phieu]),
    ...lenhThem(env.DB, 'NhapKhoCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))),
    lenhTinhLaiTon(env.DB, maHHs)
  ]);
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHs);
  phieu.SoCT = await docSoCT(env, 'NhapKho', idPhieu);
  return { idPhieu, tongTien, tongTienTruocThue, tongTienThue, phieu, tonKhoCapNhat };
}

async function luuPhieuXuat(env, data, user) {
  data = data || {};
  const items = data.items || [];
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  kiemNgayChungTu(data.Ngay || homNayVN());
  await chanKhoaSo(env, data.Ngay || homNayVN());
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  const dong = items.map(it => ({ ...lapDongCT(it, hhMap[it.MaHH]), ...baoHanhDong(it, hhMap[it.MaHH]), GiaVon: hhMap[it.MaHH] ? Number(hhMap[it.MaHH].GiaVonTB) || 0 : 0 }));
  kiemTraTon(dong, hhMap, !!data.choPhepTonKhoAm);
  // Tạo phiếu xuất TỪ BÁO GIÁ: chặn chốt 2 lần (2 phiếu xuất cho cùng 1 báo giá -> trừ kho 2 lần).
  const idBaoGia = data.IDBaoGia ? String(data.IDBaoGia) : '';
  if (idBaoGia) {
    const bg = await first(env, `SELECT "TrangThai","IDPhieuXuat" FROM "BaoGia" WHERE "IDPhieu" = ?1`, idBaoGia);
    if (!bg) throw loi('KHONG_TIM_THAY_BAO_GIA');
    if (bg.TrangThai === 'DaChot') throw loi(`BAO_GIA_DA_CHOT: báo giá này đã được chốt thành phiếu xuất ${bg.IDPhieuXuat || ''} — không tạo thêm phiếu xuất lần 2.`);
  }
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const tongTien = tongTienTruocThue + tongTienThue;
  const idPhieu = taoId('XB');
  const phieu = {
    IDPhieu: idPhieu, Ngay: data.Ngay || homNayVN(), MaKH: data.MaKH || '', TenKH: data.TenKH || '',
    MSTKhachHang: data.MSTKhachHang || '', SoHDDT: data.SoHDDT || '', KyHieuHD: data.KyHieuHD || '', GhiChu: data.GhiChu || '',
    TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTien,
    DaThu: 0, TrangThaiHD: data.SoHDDT ? 'DaXuat' : 'ChuaXuat', NguoiTao: user.TenDangNhap, Timestamp: bayGio(), HanThanhToan: kiemHan(data.HanThanhToan, data.Ngay || homNayVN())
  };
  const maHHs = duyNhat(dong.map(d => d.MaHH));
  const lenh = [
    ...lenhThem(env.DB, 'XuatBan', [phieu]), ...lenhDanhSo(env, 'XuatBan', [phieu]),
    ...lenhThem(env.DB, 'XuatBanCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))),
    lenhTinhLaiTon(env.DB, maHHs)
  ];
  if (idBaoGia) lenh.push(env.DB.prepare(`UPDATE "BaoGia" SET "TrangThai" = 'DaChot', "IDPhieuXuat" = ?2 WHERE "IDPhieu" = ?1`).bind(idBaoGia, idPhieu));
  // Khách trả ngay: phiếu thu ghi trong CÙNG giao dịch với phiếu bán, không có chuyện bán xong mà quên ghi tiền.
  let banGhiQuy = null;
  const thu = data.thuNgay;
  if (thu && thu.PhuongThuc) {
    if (!KHOA_SO_DU_DAU[thu.PhuongThuc]) throw loi('LOAI_KHONG_HOP_LE');
    const so = thu.SoTien === undefined || thu.SoTien === null || thu.SoTien === '' ? Math.round(tongTien) : Math.round(Number(thu.SoTien));
    if (!(so > 0) || so > tongTien + 1) throw loi('SO_TIEN_KHONG_HOP_LE: số tiền thu ngay phải lớn hơn 0 và không quá tổng tiền phiếu');
    const homNay = homNayVN();
    phieu.DaThu = so;
    banGhiQuy = banGhiSoQuy('Thu', 'BanHang', so, thu.PhuongThuc, `XuatBan:${idPhieu}`, '', user.TenDangNhap, await kiemNgayTien(env, phieu.Ngay > homNay ? homNay : phieu.Ngay));
    lenh[0] = lenhThem(env.DB, 'XuatBan', [phieu])[0];
    lenh.push(...lenhThem(env.DB, 'SoQuy', [banGhiQuy]), ...lenhDanhSo(env, 'SoQuy', [banGhiQuy]));
  }
  await ghiCoKiemTon(env, lenh, dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHs);
  phieu.SoCT = await docSoCT(env, 'XuatBan', idPhieu);
  if (banGhiQuy) banGhiQuy.SoCT = await docSoCT(env, 'SoQuy', banGhiQuy.IDPhieu);
  return { idPhieu, tongTien, tongTienTruocThue, tongTienThue, phieu, tonKhoCapNhat, idBaoGia: idBaoGia || undefined, banGhiQuy };
}

const TRANG_THAI_SC = ['TiepNhan', 'DangSua', 'ChoLinhKien', 'HoanThanh', 'DaGiaoTra', 'Huy'];
async function luuPhieuSuaChua(env, data, user) {
  data = data || {};
  kiemNgayChungTu(data.Ngay || homNayVN());
  kiemNgayXa(data.NgayHenTra, 'ngày hẹn trả');
  if (data.TrangThai && (!TRANG_THAI_SC.includes(data.TrangThai) || data.TrangThai === 'Huy')) throw loi('TRANG_THAI_KHONG_HOP_LE');
  await chanKhoaSo(env, data.Ngay || homNayVN());
  const items = data.items || [];
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  const dong = items.map(it => ({ ...lapDongCT(it, hhMap[it.MaHH]), GiaVon: hhMap[it.MaHH] ? Number(hhMap[it.MaHH].GiaVonTB) || 0 : 0 }));
  kiemTraTon(dong, hhMap, !!data.choPhepTonKhoAm);
  const tongTienLinhKien = tong(dong, d => d.ThanhTien), tongTienLinhKienThue = tong(dong, d => d.TienThue);
  const tienCong = Number(data.TienCong) || 0;
  const tienCongThue = tinhTienThue(tienCong, data.TienCongThueSuat);
  const tongTienTruocThue = tienCong + tongTienLinhKien;
  const tongTienThue = tienCongThue + tongTienLinhKienThue;
  const tongTien = tongTienTruocThue + tongTienThue;
  const idPhieu = taoId('SC');
  const phieu = {
    IDPhieu: idPhieu, Ngay: data.Ngay || homNayVN(), MaKH: data.MaKH || '', TenKH: data.TenKH || '', SDT: data.SDT || '',
    ThietBi: data.ThietBi || '', TinhTrangTiepNhan: data.TinhTrangTiepNhan || '', PhuKienKemTheo: data.PhuKienKemTheo || '',
    NguoiPhuTrach: data.NguoiPhuTrach || '', TrangThai: data.TrangThai || 'TiepNhan',
    NgayHenTra: data.NgayHenTra || '', NgayHoanThanh: '',
    TienCong: tienCong, TienCongThueSuat: data.TienCongThueSuat || '0', TienCongThue: tienCongThue,
    TongTienLinhKien: tongTienLinhKien, TongTienLinhKienThue: tongTienLinhKienThue,
    TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTien, DaThu: 0,
    SoHDDT: '', KyHieuHD: '', TrangThaiHD: 'ChuaXuat', BaoHanhNgay: Number(data.BaoHanhNgay) || 0,
    GhiChu: data.GhiChu || '', NguoiTao: user.TenDangNhap, Timestamp: bayGio()
  };
  const maHHs = duyNhat(dong.map(d => d.MaHH));
  const lenh = [...lenhThem(env.DB, 'SuaChua', [phieu]), ...lenhDanhSo(env, 'SuaChua', [phieu])];
  if (dong.length) lenh.push(...lenhThem(env.DB, 'SuaChuaCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))), lenhTinhLaiTon(env.DB, maHHs));
  await ghiCoKiemTon(env, lenh, dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = dong.length ? await sauKhiGhiKho(env, maHHs) : {};
  phieu.SoCT = await docSoCT(env, 'SuaChua', idPhieu);
  return { idPhieu, tongTien, tongTienTruocThue, tongTienThue, phieu, tonKhoCapNhat };
}

async function luuPhieuGiaCong(env, data, user) {
  data = data || {};
  if (!['NhanGiaCongChoKhach', 'ThueNgoaiGiaCong'].includes(data.Loai)) throw loi('LOAI_GIA_CONG_KHONG_HOP_LE');
  kiemNgayChungTu(data.Ngay || homNayVN());
  kiemNgayXa(data.NgayHenTra, 'ngày hẹn trả');
  await chanKhoaSo(env, data.Ngay || homNayVN());
  const items = data.items || [];
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  const dong = items.map(it => ({ ...lapDongCT(it, hhMap[it.MaHH]), GiaVon: hhMap[it.MaHH] ? Number(hhMap[it.MaHH].GiaVonTB) || 0 : 0 }));
  kiemTraTon(dong, hhMap, !!data.choPhepTonKhoAm);
  const chiPhiTruocThue = Number(data.ChiPhiGiaCong) || 0;
  const tienThueGiaCong = tinhTienThue(chiPhiTruocThue, data.ThueSuatGiaCong);
  const chiPhiSauThue = chiPhiTruocThue + tienThueGiaCong;
  const idPhieu = taoId('GC');
  const phieu = {
    IDPhieu: idPhieu, Loai: data.Loai, Ngay: data.Ngay || homNayVN(), MaDoiTac: data.MaDoiTac || '', TenDoiTac: data.TenDoiTac || '',
    MoTaCongViec: data.MoTaCongViec || '', SoLuongSanPham: Number(data.SoLuongSanPham) || 0, DonViTinh: data.DonViTinh || '',
    ChiPhiGiaCongTruocThue: chiPhiTruocThue, ThueSuatGiaCong: data.ThueSuatGiaCong || '0', TienThueGiaCong: tienThueGiaCong,
    ChiPhiGiaCong: chiPhiSauThue, TrangThai: data.TrangThai || 'TiepNhan', NgayHenTra: data.NgayHenTra || '', NgayHoanThanh: '',
    DaThu: 0, DaTra: 0, SoHDDT: '', KyHieuHD: '', TrangThaiHD: 'ChuaXuat', GhiChu: data.GhiChu || '',
    NguoiTao: user.TenDangNhap, Timestamp: bayGio()
  };
  const maHHs = duyNhat(dong.map(d => d.MaHH));
  const lenh = [...lenhThem(env.DB, 'GiaCong', [phieu]), ...lenhDanhSo(env, 'GiaCong', [phieu])];
  if (dong.length) lenh.push(...lenhThem(env.DB, 'GiaCongCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))), lenhTinhLaiTon(env.DB, maHHs));
  await ghiCoKiemTon(env, lenh, dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = dong.length ? await sauKhiGhiKho(env, maHHs) : {};
  phieu.SoCT = await docSoCT(env, 'GiaCong', idPhieu);
  return { idPhieu, chiPhiSauThue, phieu, tonKhoCapNhat };
}

async function capNhatTrangThai(env, bang, idPhieu, trangThai, ngayHoanThanh) {
  const kq = ngayHoanThanh
    ? await run(env, `UPDATE "${bang}" SET "TrangThai" = ?2, "NgayHoanThanh" = ?3 WHERE "IDPhieu" = ?1`, idPhieu, trangThai || '', ngayHoanThanh)
    : await run(env, `UPDATE "${bang}" SET "TrangThai" = ?2 WHERE "IDPhieu" = ?1`, idPhieu, trangThai || '');
  if (!kq.meta.changes) throw loi('KHONG_TIM_THAY_PHIEU');
  return { updated: true };
}

// Huỷ phiếu sửa chữa = phiếu không còn doanh thu, công nợ và linh kiện trở lại kho (SoLuongQuyDoi = 0, dòng vẫn giữ để xem).
// Bỏ huỷ thì linh kiện xuất lại.
async function capNhatTrangThaiSC(env, idPhieu, trangThai, ngayHoanThanh) {
  if (!TRANG_THAI_SC.includes(trangThai)) throw loi('TRANG_THAI_KHONG_HOP_LE');
  kiemNgayXa(ngayHoanThanh, 'ngày hoàn thành');
  const p = await first(env, `SELECT * FROM "SuaChua" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  const seHuy = trangThai === 'Huy';
  if ((p.TrangThai === 'Huy') === seHuy) return capNhatTrangThai(env, 'SuaChua', idPhieu, trangThai, ngayHoanThanh);
  await chanKhoaSo(env, p.Ngay);
  if (seHuy) {
    if (p.TrangThaiHD === 'DaXuat') throw loi(`DA_XUAT_HOA_DON: Phiếu ${soCT(p)} đã xuất hoá đơn điện tử nên không huỷ được. ${HUONG_DAN_HOA_DON}`);
    const tien = await first(env, `SELECT (SELECT COUNT(*) FROM "SoQuy" WHERE "NguonGoc" = ?1) + (SELECT COUNT(*) FROM "CanTru" WHERE "IDPhieu" = ?2) n`, `SuaChua:${idPhieu}`, idPhieu);
    if (Number(tien.n) || Number(p.DaThu) > 0) throw loi(`PHIEU_DA_THU_CHI: Phiếu ${soCT(p)} đã thu tiền nên không huỷ được. Nếu có thu phí kiểm tra thì sửa phiếu còn đúng phí đó rồi chuyển "Đã giao trả"; nếu không thu gì thì huỷ khoản thu ở Sổ quỹ trước.`);
  }
  const ct = await allRaw(env, `SELECT "MaHH","SoLuong","HeSoQuyDoi","SoLuongQuyDoi" FROM "SuaChuaCT" WHERE "IDPhieu" = ?1`, idPhieu);
  const maHHs = duyNhat(ct.map(r => r.MaHH));
  // Số cần xuất thêm khi bỏ huỷ (phiếu huỷ từ bản cũ vẫn đang trừ kho thì không trừ lần nữa).
  const xuatThem = seHuy ? [] : ct.map(r => ({ MaHH: r.MaHH, SoLuongQuyDoi: (Number(r.SoLuong) || 0) * (Number(r.HeSoQuyDoi) || 1) - (Number(r.SoLuongQuyDoi) || 0) })).filter(r => r.SoLuongQuyDoi > 0);
  if (xuatThem.length) kiemTraTon(xuatThem, await layHangHoaMap(env, maHHs), false);
  const lenh = [
    env.DB.prepare(`UPDATE "SuaChua" SET "TrangThai" = ?2, "NgayHoanThanh" = COALESCE(NULLIF(?3,''), "NgayHoanThanh") WHERE "IDPhieu" = ?1`).bind(idPhieu, trangThai, ngayHoanThanh || ''),
    env.DB.prepare(`UPDATE "SuaChuaCT" SET "SoLuongQuyDoi" = ${seHuy ? '0' : '"SoLuong" * COALESCE(NULLIF("HeSoQuyDoi",0),1)'} WHERE "IDPhieu" = ?1`).bind(idPhieu)
  ];
  if (maHHs.length) lenh.push(lenhTinhLaiTon(env.DB, maHHs));
  await ghiCoKiemTon(env, lenh, xuatThem, false);
  const tonKhoCapNhat = maHHs.length ? await sauKhiGhiKho(env, maHHs) : {};
  return { updated: true, tonKhoCapNhat };
}

// ================== HOÁ ĐƠN & THANH TOÁN ==================
// Xoá trống số hoá đơn = bỏ đánh dấu "Đã xuất", dành cho trường hợp gõ nhầm số vào phiếu. Vì việc này mở khoá sửa và xoá phiếu
// nên chỉ Admin. Hoá đơn đã phát hành thật thì không huỷ được nữa (Nghị định 254/2026): phải điều chỉnh hoặc thay thế.
// Kỳ đã khoá sổ: vẫn bổ sung được số cho phiếu CHƯA có số, nhưng không đổi hay xoá số đã ghi.
async function capNhatHoaDon(env, bang, idPhieu, soHDDT, kyHieuHD, user) {
  const so = String(soHDDT || '').trim();
  const cu = await first(env, `SELECT "TrangThaiHD","SoHDDT","Ngay" FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!cu) throw loi('KHONG_TIM_THAY_PHIEU');
  if (so && bang === 'SuaChua' && await first(env, `SELECT 1 FROM "SuaChua" WHERE "IDPhieu" = ?1 AND "TrangThai" = 'Huy'`, idPhieu)) throw loi('PHIEU_DA_HUY: phiếu đã huỷ nên không ghi hoá đơn');
  if (!so && cu.TrangThaiHD === 'DaXuat' && user.VaiTro !== ROLES.ADMIN) throw loi('KHONG_CO_QUYEN');
  if ((cu.SoHDDT || cu.TrangThaiHD === 'DaXuat') && so !== String(cu.SoHDDT || '')) await chanKhoaSo(env, cu.Ngay);
  const kq = await run(env, `UPDATE "${bang}" SET "SoHDDT" = ?2, "KyHieuHD" = ?3, "TrangThaiHD" = ?4 WHERE "IDPhieu" = ?1`, idPhieu, so, String(kyHieuHD || ''), so ? 'DaXuat' : 'ChuaXuat');
  if (!kq.meta.changes) throw loi('KHONG_TIM_THAY_PHIEU');
  return { updated: true };
}

function banGhiSoQuy(loai, nhomMuc, soTien, phuongThuc, nguonGoc, moTa, nguoiTao, ngayTuyChon) {
  if (!soTien || Number(soTien) <= 0) return null;
  return {
    IDPhieu: taoId('QUY'), Ngay: ngayTuyChon || homNayVN(), Loai: loai, NhomMuc: nhomMuc, SoTien: Number(soTien),
    PhuongThuc: ['TienMat', 'ChuyenKhoan', 'The'].includes(phuongThuc) ? phuongThuc : 'TienMat',
    NguonGoc: nguonGoc || 'TuDo', MoTa: moTa || '', NguoiTao: nguoiTao || '', Timestamp: bayGio()
  };
}

const NHOM_MUC_THEO_BANG = { XuatBan: 'BanHang', NhapKho: 'MuaHang', SuaChua: 'SuaChua', GiaCong: 'GiaCong' };
// Ngày thu/chi tiền: chọn được ngày đã qua, không nhận ngày sau hôm nay, không ghi vào kỳ đã khoá sổ.
async function kiemNgayTien(env, ngay) {
  const n = ngay || homNayVN();
  if (!laNgayISO(n)) throw loi('NGAY_KHONG_HOP_LE: chọn lại ngày thu, chi');
  if (n > homNayVN()) throw loi('NGAY_KHONG_HOP_LE: ngày thu, chi không được sau hôm nay');
  if (n < NGAY_SOM_NHAT || !ngayCoThat(n)) throw loi('NGAY_KHONG_HOP_LE: ngày thu, chi không hợp lý, kiểm tra lại năm');
  await chanKhoaSo(env, n);
  return n;
}
// Ghi tiền đúng 1 lần: khoaGui do trình duyệt tạo khi mở form. kiemSau = các điều kiện "phải KHÔNG có dòng nào" kiểm sau khi ghi,
// ngay trong giao dịch: có dòng thì chèn lại chính khoá đó -> trùng khoá -> huỷ cả giao dịch. [{ sql: 'SELECT 1 ...', thamSo }]
async function ghiTienMotLan(env, khoaGui, lenh, kiemSau = []) {
  const khoa = String(khoaGui || '').slice(0, 80) || crypto.randomUUID(), db = env.DB;
  try {
    return (await db.batch([
      db.prepare(`DELETE FROM "GuiMotLan" WHERE "Timestamp" < ?1`).bind(new Date(Date.now() - 3 * 86400e3).toISOString()),
      db.prepare(`INSERT INTO "GuiMotLan" ("Khoa","Timestamp") VALUES (?1, ?2)`).bind(khoa, bayGio()), ...lenh,
      ...kiemSau.map(k => db.prepare(`INSERT INTO "GuiMotLan" ("Khoa") SELECT ?1 WHERE EXISTS (${k.sql})`).bind(khoa, ...k.thamSo))
    ])).slice(2, 2 + lenh.length);
  } catch (e) {
    if (!/GuiMotLan/.test(String(e.message))) throw e;
    if (await first(env, `SELECT 1 co FROM "GuiMotLan" WHERE "Khoa" = ?1`, khoa)) throw loi('DA_GHI_ROI: khoản này đã được ghi, không ghi thêm lần nữa');
    throw loi('PHIEU_VUA_THAY_DOI: số nợ vừa thay đổi, mở lại để xem số mới rồi ghi');
  }
}
// Cộng tiền đã thu/đã trả + ghi Sổ quỹ trong CÙNG 1 giao dịch (bản GAS là 2 bước rời, có thể lệch nhau).
async function capNhatThanhToan(env, bang, cot, idPhieu, soTien, phuongThuc, tenNguoiDung, o = {}) {
  if (!['DaThu', 'DaTra'].includes(cot)) throw loi('LOAI_TIEN_KHONG_HOP_LE');
  const found = await first(env, `SELECT * FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!found) throw loi('KHONG_TIM_THAY_PHIEU');
  if (bang === 'SuaChua' && found.TrangThai === 'Huy') throw loi('PHIEU_DA_HUY: phiếu đã huỷ nên không thu tiền');
  if (bang === 'GiaCong' && cot !== (found.Loai === 'NhanGiaCongChoKhach' ? 'DaThu' : 'DaTra')) throw loi('LOAI_TIEN_KHONG_HOP_LE');
  const so = Number(soTien) || 0;
  if (so <= 0) throw loi('SO_TIEN_KHONG_HOP_LE');
  const banGhiQuy = banGhiSoQuy(cot === 'DaThu' ? 'Thu' : 'Chi', NHOM_MUC_THEO_BANG[bang] || 'ChiKhac', so, phuongThuc, `${bang}:${idPhieu}`, o.moTa || '', tenNguoiDung, await kiemNgayTien(env, o.ngay));
  await ghiTienMotLan(env, o.khoaGui, [...(o.lenhThemVao || []), env.DB.prepare(`UPDATE "${bang}" SET "${cot}" = COALESCE("${cot}",0) + ?2 WHERE "IDPhieu" = ?1`).bind(idPhieu, so),
    ...lenhThem(env.DB, 'SoQuy', [banGhiQuy]), ...lenhDanhSo(env, 'SoQuy', [banGhiQuy])]);
  banGhiQuy.SoCT = await docSoCT(env, 'SoQuy', banGhiQuy.IDPhieu);
  return { updated: true, banGhiQuy };
}

async function bulkCapNhatHoaDon(env, items) {
  if (!items || !items.length) throw loi('KHONG_CO_DU_LIEU');
  const bangTheoLoai = { xuat: 'XuatBan', nhap: 'NhapKho', suachua: 'SuaChua', giacong: 'GiaCong' };
  const loiDs = []; let thanhCong = 0;
  const nhom = {};
  for (const it of items) {
    const bang = bangTheoLoai[it.sheetType];
    if (!bang) { loiDs.push({ idPhieu: it.idPhieu, error: 'LOAI_KHONG_HOP_LE' }); continue; }
    (nhom[bang] = nhom[bang] || []).push(it);
  }
  const lenh = [];
  const khoa = await docNgayKhoa(env);
  for (const bang of Object.keys(nhom)) {
    const ds = nhom[bang];
    const cotSo = bang === 'NhapKho' ? 'SoHDMuaVao' : 'SoHDDT';
    const tonTai = new Map((await allRaw(env, `SELECT "IDPhieu", "Ngay", "${cotSo}" so FROM "${bang}" WHERE "IDPhieu" IN (SELECT value FROM json_each(?1))`, JSON.stringify(ds.map(i => i.idPhieu)))).map(r => [r.IDPhieu, r]));
    const hopLe = ds.filter(i => {
      const cu = tonTai.get(i.idPhieu);
      if (!cu) { loiDs.push({ idPhieu: i.idPhieu, error: 'KHONG_TIM_THAY_PHIEU' }); return false; }
      if (cu.so && String(cu.so) !== String(i.soHDDT || '') && thuocKyKhoa(cu.Ngay, khoa)) { loiDs.push({ idPhieu: i.idPhieu, error: loiKhoaSo(khoa, `không đổi được số hoá đơn của phiếu ngày ${ngayVN(cu.Ngay)}`).message }); return false; }
      return true;
    });
    if (!hopLe.length) continue;
    const du = JSON.stringify(hopLe.map(i => ({ id: i.idPhieu, so: String(i.soHDDT || ''), kh: String(i.kyHieuHD || '') })));
    // 1 câu cho cả danh sách (json_each), thay vì mỗi phiếu 1 câu — giữ số lệnh D1 thấp dù đồng bộ hàng trăm hoá đơn.
    if (bang === 'NhapKho') {
      lenh.push(env.DB.prepare(`UPDATE "NhapKho" SET "SoHDMuaVao" = (SELECT json_extract(value,'$.so') FROM json_each(?1) WHERE json_extract(value,'$.id') = "NhapKho"."IDPhieu")
        WHERE "IDPhieu" IN (SELECT json_extract(value,'$.id') FROM json_each(?1))`).bind(du));
    } else {
      lenh.push(env.DB.prepare(`UPDATE "${bang}" SET
          "SoHDDT" = (SELECT json_extract(value,'$.so') FROM json_each(?1) WHERE json_extract(value,'$.id') = "${bang}"."IDPhieu"),
          "KyHieuHD" = (SELECT json_extract(value,'$.kh') FROM json_each(?1) WHERE json_extract(value,'$.id') = "${bang}"."IDPhieu"),
          "TrangThaiHD" = 'DaXuat'
        WHERE "IDPhieu" IN (SELECT json_extract(value,'$.id') FROM json_each(?1))`).bind(du));
    }
    thanhCong += hopLe.length;
  }
  if (lenh.length) await env.DB.batch(lenh);
  return { thanhCong, tongSo: items.length, loi: loiDs };
}

const HUONG_DAN_HOA_DON = 'Nếu chỉ gõ nhầm số hoá đơn vào phiếu này: mở "Cập nhật hoá đơn", xoá trống số rồi lưu, sau đó thử lại. Nếu hoá đơn đã phát hành thật: giữ nguyên phiếu, xử lý bằng hoá đơn điều chỉnh hoặc thay thế; khách trả hàng thì lập phiếu ở tab Trả hàng.';
// ================== XOÁ PHIẾU (hoàn kho = tính lại từ sổ sau khi xoá, không cộng/trừ tay) ==================
async function xoaPhieu(env, bang, idPhieu, choPhepTonKhoAm) {
  const bangCT = CT_TABLE[bang];
  const found = await first(env, `SELECT * FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!found) throw loi('KHONG_TIM_THAY_PHIEU');
  await chanKhoaSo(env, found.Ngay);
  await chanNeuCoTraHang(env, idPhieu, 'xoá');
  if (found.TrangThaiHD === 'DaXuat') throw loi(`DA_XUAT_HOA_DON: Phiếu ${soCT(found)} đã xuất hoá đơn điện tử${found.SoHDDT ? ' (số ' + found.SoHDDT + ')' : ''} nên không xoá được. ${HUONG_DAN_HOA_DON}`);
  // Đã thu/chi thì phải huỷ khoản trong Sổ quỹ trước — không tự xoá tiền, cũng không để dòng quỹ mồ côi.
  const quy = await allRaw(env, `SELECT "Ngay","SoTien" FROM "SoQuy" WHERE "NguonGoc" = ?1 ORDER BY "Ngay","Timestamp"`, `${bang}:${idPhieu}`);
  if (quy.length) {
    const ds = quy.slice(0, 5).map(q => `${ngayVN(q.Ngay)}: ${tienVN(q.SoTien)} đ`).join('; ');
    throw loi(`PHIEU_DA_THU_CHI: Phiếu ${soCT(found)} đang có ${quy.length} khoản trong Sổ quỹ (${ds}${quy.length > 5 ? '; …' : ''}). Vào tab Sổ quỹ, bấm huỷ các khoản này trước rồi mới xoá phiếu.`);
  }
  const canTru = await first(env, `SELECT COUNT(*) n FROM "CanTru" WHERE "IDPhieu" = ?1`, idPhieu);
  if (Number(canTru.n)) throw loi(`PHIEU_DA_THU_CHI: Phiếu ${soCT(found)} đang có dòng trừ tiền ứng trước. Mở phiếu, huỷ các dòng đó ở phần "Các lần thanh toán" rồi mới xoá phiếu.`);
  // Xoá phiếu nhập mà hàng đã xuất rồi thì tồn kho âm: báo rõ, chỉ xoá khi người dùng xác nhận.
  if (bang === 'NhapKho' && !choPhepTonKhoAm) {
    const am = await allRaw(env, `SELECT h."TenHH" ten, h."DVT" dvt, h."TonKho" ton, SUM(c."SoLuongQuyDoi") sl FROM "NhapKhoCT" c JOIN "HangHoa" h ON h."MaHH" = c."MaHH"
      WHERE c."IDPhieu" = ?1 AND h."Loai" = 'HangHoa' GROUP BY c."MaHH" HAVING h."TonKho" - SUM(c."SoLuongQuyDoi") < -0.00001`, idPhieu);
    if (am.length) throw loi(`TON_KHO_SE_AM: Hàng của phiếu ${soCT(found)} đã xuất bớt nên xoá phiếu sẽ âm kho: ${am.slice(0, 5).map(x => `${x.ten} (còn ${lamTron4(x.ton)}, phiếu nhập ${lamTron4(x.sl)} ${x.dvt || ''})`).join('; ')}${am.length > 5 ? '; …' : ''}.`);
  }
  const ct = await allRaw(env, `SELECT "MaHH" FROM "${bangCT}" WHERE "IDPhieu" = ?1`, idPhieu);
  const maHHs = duyNhat(ct.map(r => r.MaHH));
  const lenh = [
    env.DB.prepare(`DELETE FROM "${bangCT}" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`DELETE FROM "${bang}" WHERE "IDPhieu" = ?1`).bind(idPhieu)
  ];
  if (maHHs.length) lenh.push(lenhTinhLaiTon(env.DB, maHHs));
  // Xoá phiếu xuất được tạo từ báo giá -> báo giá mở lại (về "Đã gửi khách") để chốt lại được, không treo trạng thái "Đã chốt".
  if (bang === 'XuatBan') lenh.push(env.DB.prepare(`UPDATE "BaoGia" SET "TrangThai" = 'DaGui', "IDPhieuXuat" = '' WHERE "IDPhieuXuat" = ?1`).bind(idPhieu));
  await env.DB.batch(lenh);
  if (maHHs.length) await tinhLaiGiaVon(env, maHHs);
  return { deleted: true, soDongHoanTon: ct.length };
}

// ================== SỬA PHIẾU (Xuất bán / Sửa chữa / Gia công) KHI CHƯA XUẤT HOÁ ĐƠN ĐIỆN TỬ ==================
// Chỉ cho sửa khi TrangThaiHD chưa là 'DaXuat' — hoá đơn đã xuất thì số liệu đã gửi cơ quan thuế, sửa ở đây
// sẽ lệch với hoá đơn thật. Toàn bộ việc xoá dòng cũ + ghi dòng mới + cập nhật phiếu + tính lại tồn phải nằm
// trong ĐÚNG 1 lệnh batch (1 giao dịch D1) — nếu kiểm tra tồn kho cho dòng mới thất bại thì KHÔNG được xoá
// dòng cũ trước đó (tách thành 2 batch sẽ có nguy cơ: batch 1 lỡ xoá xong, batch 2 mới báo lỗi tồn kho ->
// phiếu mất dòng chi tiết mà không sửa được gì, dữ liệu kẹt giữa chừng). Vì vậy kiểm tra tồn kho ở đây làm
// hoàn toàn trong JS (không đụng DB): coi như đã "hoàn" lại các dòng cũ vào tồn hiện tại rồi mới kiểm tra
// dòng mới có đủ tồn hay không — chỉ khi qua được bước này mới phát 1 batch duy nhất để ghi thật.
async function chanNeuDaXuatHD(phieuCu, idPhieu) {
  if (!phieuCu) throw loi('KHONG_TIM_THAY_PHIEU');
  if (phieuCu.TrangThaiHD === 'DaXuat') throw loi(`DA_XUAT_HOA_DON: Phiếu ${soCT(phieuCu)} đã xuất hoá đơn điện tử (số ${phieuCu.SoHDDT || ''}), không sửa trực tiếp được. ${HUONG_DAN_HOA_DON}`);
}
// Phiếu đã trừ tiền ứng trước của khách A thì không đổi sang khách B (tiền ứng của A đang nằm trong phiếu).
async function chanDoiDoiTac(env, idPhieu, maCu, maMoi) {
  if (String(maCu || '') === String(maMoi || '')) return;
  const c = await first(env, `SELECT COUNT(*) n FROM "CanTru" WHERE "IDPhieu" = ?1`, idPhieu);
  if (Number(c.n)) throw loi('PHIEU_DA_THU_CHI: Phiếu đang dùng tiền ứng trước của đối tác hiện tại nên không đổi sang đối tác khác được. Mở phiếu, huỷ dòng trừ ứng trước rồi sửa lại.');
}
async function chanNeuCoTraHang(env, idPhieu, viec) {
  const r = await first(env, `SELECT COUNT(*) n, MIN(COALESCE("SoCT","IDPhieu")) ma FROM "TraHang" WHERE "IDPhieuGoc" = ?1`, idPhieu);
  if (Number(r.n)) throw loi(`PHIEU_CO_TRA_HANG: Phiếu này đang có ${r.n} phiếu trả hàng (${r.ma}${r.n > 1 ? ', …' : ''}) nên không ${viec} được. Xoá phiếu trả hàng ở tab Trả hàng trước.`);
}
async function chuanBiSuaPhieu(env, bangCT, idPhieu, items, choPhepTonKhoAm, daHuy) {
  const ctCu = await allRaw(env, `SELECT "MaHH","SoLuong","HeSoQuyDoi","SoLuongQuyDoi"${bangCT === 'NhapKhoCT' ? '' : ',"GiaVon"'} FROM "${bangCT}" WHERE "IDPhieu" = ?1`, idPhieu);
  const maHHCu = duyNhat(ctCu.map(r => r.MaHH));
  const hoanTon = {};
  ctCu.forEach(r => { hoanTon[r.MaHH] = (hoanTon[r.MaHH] || 0) + (Number(r.SoLuongQuyDoi) || 0); });
  const hhMap = await layHangHoaMap(env, duyNhat([...maHHCu, ...items.map(i => i.MaHH)]));
  // Tồn "ảo" = tồn hiện tại (đã bị trừ bởi dòng cũ) + phần vừa hoàn của dòng cũ — CHƯA ghi gì xuống DB.
  Object.keys(hoanTon).forEach(ma => { if (hhMap[ma]) hhMap[ma] = { ...hhMap[ma], TonKho: (Number(hhMap[ma].TonKho) || 0) + hoanTon[ma] }; });
  const dong = items.map(it => lapDongCT(it, hhMap[it.MaHH]));
  if (daHuy) dong.forEach(d => { d.SoLuongQuyDoi = 0; }); // phiếu đã huỷ không giữ hàng
  kiemTraTon(dong, hhMap, !!choPhepTonKhoAm || !!daHuy);
  return { dong, hhMap, maHHCu, ctCu };
}

async function suaPhieuXuat(env, idPhieu, data) {
  data = data || {};
  const items = data.items || [];
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  const phieuCu = await first(env, `SELECT * FROM "XuatBan" WHERE "IDPhieu" = ?1`, idPhieu);
  await chanNeuDaXuatHD(phieuCu, idPhieu);
  if (data.Ngay && data.Ngay !== phieuCu.Ngay) kiemNgayChungTu(data.Ngay);
  await chanKhoaSo(env, phieuCu.Ngay, data.Ngay || phieuCu.Ngay);
  await chanNeuCoTraHang(env, idPhieu, 'sửa');
  await chanDoiDoiTac(env, idPhieu, phieuCu.MaKH, data.MaKH);
  const { dong: dongTho, hhMap, maHHCu, ctCu } = await chuanBiSuaPhieu(env, 'XuatBanCT', idPhieu, items, data.choPhepTonKhoAm);
  const dong = (await giuGiaVon(env, phieuCu, data.Ngay || phieuCu.Ngay, ctCu, dongTho, hhMap)).map((d, i) => ({ ...d, ...baoHanhDong(items[i], hhMap[d.MaHH]) }));
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const tongTien = tongTienTruocThue + tongTienThue;
  const maHHHopNhat = duyNhat([...maHHCu, ...dong.map(d => d.MaHH)]);
  const han = data.HanThanhToan === undefined ? phieuCu.HanThanhToan : kiemHan(data.HanThanhToan, data.Ngay || phieuCu.Ngay);
  await ghiCoKiemTon(env, [
    env.DB.prepare(`DELETE FROM "XuatBanCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`UPDATE "XuatBan" SET "Ngay"=?2,"MaKH"=?3,"TenKH"=?4,"MSTKhachHang"=?5,"GhiChu"=?6,"TongTienTruocThue"=?7,"TongTienThue"=?8,"TongTien"=?9,"HanThanhToan"=?10 WHERE "IDPhieu"=?1`)
      .bind(idPhieu, data.Ngay || phieuCu.Ngay, data.MaKH || '', data.TenKH || '', data.MSTKhachHang || '', data.GhiChu || '', tongTienTruocThue, tongTienThue, tongTien, han || null),
    ...lenhDoiNam(env, 'XuatBan', phieuCu, data.Ngay || phieuCu.Ngay),
    ...lenhThem(env.DB, 'XuatBanCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))),
    lenhTinhLaiTon(env.DB, maHHHopNhat)
  ], dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHHopNhat);
  const phieu = await first(env, `SELECT * FROM "XuatBan" WHERE "IDPhieu" = ?1`, idPhieu);
  return { idPhieu, phieu, tonKhoCapNhat };
}

async function suaPhieuSuaChua(env, idPhieu, data) {
  data = data || {};
  const items = data.items || [];
  const phieuCu = await first(env, `SELECT * FROM "SuaChua" WHERE "IDPhieu" = ?1`, idPhieu);
  await chanNeuDaXuatHD(phieuCu, idPhieu);
  if (data.Ngay && data.Ngay !== phieuCu.Ngay) kiemNgayChungTu(data.Ngay);
  await chanKhoaSo(env, phieuCu.Ngay, data.Ngay || phieuCu.Ngay);
  await chanDoiDoiTac(env, idPhieu, phieuCu.MaKH, data.MaKH);
  kiemNgayXa(data.NgayHenTra, 'ngày hẹn trả');
  const chuanBi = await chuanBiSuaPhieu(env, 'SuaChuaCT', idPhieu, items, data.choPhepTonKhoAm, phieuCu.TrangThai === 'Huy');
  const { maHHCu } = chuanBi;
  const dong = await giuGiaVon(env, phieuCu, data.Ngay || phieuCu.Ngay, chuanBi.ctCu, chuanBi.dong, chuanBi.hhMap);
  const tongTienLinhKien = tong(dong, d => d.ThanhTien), tongTienLinhKienThue = tong(dong, d => d.TienThue);
  const tienCong = Number(data.TienCong) || 0;
  const tienCongThue = tinhTienThue(tienCong, data.TienCongThueSuat);
  const tongTienTruocThue = tienCong + tongTienLinhKien;
  const tongTienThue = tienCongThue + tongTienLinhKienThue;
  const tongTien = tongTienTruocThue + tongTienThue;
  const maHHHopNhat = duyNhat([...maHHCu, ...dong.map(d => d.MaHH)]);
  const lenh = [
    env.DB.prepare(`DELETE FROM "SuaChuaCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`UPDATE "SuaChua" SET "Ngay"=?2,"MaKH"=?3,"TenKH"=?4,"SDT"=?5,"ThietBi"=?6,"TinhTrangTiepNhan"=?7,"PhuKienKemTheo"=?8,
        "NguoiPhuTrach"=?9,"NgayHenTra"=?10,"BaoHanhNgay"=?11,"TienCong"=?12,"TienCongThueSuat"=?13,"TienCongThue"=?14,
        "TongTienLinhKien"=?15,"TongTienLinhKienThue"=?16,"TongTienTruocThue"=?17,"TongTienThue"=?18,"TongTien"=?19,"GhiChu"=?20
      WHERE "IDPhieu"=?1`)
      .bind(idPhieu, data.Ngay || phieuCu.Ngay, data.MaKH || '', data.TenKH || '', data.SDT || '', data.ThietBi || '',
        data.TinhTrangTiepNhan || '', data.PhuKienKemTheo || '', data.NguoiPhuTrach || '', data.NgayHenTra || '',
        Number(data.BaoHanhNgay) || 0, tienCong, data.TienCongThueSuat || '0', tienCongThue,
        tongTienLinhKien, tongTienLinhKienThue, tongTienTruocThue, tongTienThue, tongTien, data.GhiChu || '')
  ];
  lenh.push(...lenhDoiNam(env, 'SuaChua', phieuCu, data.Ngay || phieuCu.Ngay));
  if (dong.length) lenh.push(...lenhThem(env.DB, 'SuaChuaCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))));
  if (maHHHopNhat.length) lenh.push(lenhTinhLaiTon(env.DB, maHHHopNhat));
  await ghiCoKiemTon(env, lenh, dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = maHHHopNhat.length ? await sauKhiGhiKho(env, maHHHopNhat) : {};
  const phieu = await first(env, `SELECT * FROM "SuaChua" WHERE "IDPhieu" = ?1`, idPhieu);
  return { idPhieu, phieu, tonKhoCapNhat };
}

async function suaPhieuGiaCong(env, idPhieu, data) {
  data = data || {};
  const items = data.items || [];
  const phieuCu = await first(env, `SELECT * FROM "GiaCong" WHERE "IDPhieu" = ?1`, idPhieu);
  await chanNeuDaXuatHD(phieuCu, idPhieu);
  if (data.Ngay && data.Ngay !== phieuCu.Ngay) kiemNgayChungTu(data.Ngay);
  await chanKhoaSo(env, phieuCu.Ngay, data.Ngay || phieuCu.Ngay);
  await chanDoiDoiTac(env, idPhieu, phieuCu.MaDoiTac, data.MaDoiTac);
  kiemNgayXa(data.NgayHenTra, 'ngày hẹn trả');
  const chuanBi = await chuanBiSuaPhieu(env, 'GiaCongCT', idPhieu, items, data.choPhepTonKhoAm);
  const { maHHCu } = chuanBi;
  const dong = await giuGiaVon(env, phieuCu, data.Ngay || phieuCu.Ngay, chuanBi.ctCu, chuanBi.dong, chuanBi.hhMap);
  const chiPhiTruocThue = Number(data.ChiPhiGiaCong) || 0;
  const tienThueGiaCong = tinhTienThue(chiPhiTruocThue, data.ThueSuatGiaCong);
  const chiPhiSauThue = chiPhiTruocThue + tienThueGiaCong;
  const maHHHopNhat = duyNhat([...maHHCu, ...dong.map(d => d.MaHH)]);
  const lenh = [
    env.DB.prepare(`DELETE FROM "GiaCongCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`UPDATE "GiaCong" SET "Ngay"=?2,"MaDoiTac"=?3,"TenDoiTac"=?4,"MoTaCongViec"=?5,"SoLuongSanPham"=?6,"DonViTinh"=?7,
        "ChiPhiGiaCongTruocThue"=?8,"ThueSuatGiaCong"=?9,"TienThueGiaCong"=?10,"ChiPhiGiaCong"=?11,"NgayHenTra"=?12,"GhiChu"=?13
      WHERE "IDPhieu"=?1`)
      .bind(idPhieu, data.Ngay || phieuCu.Ngay, data.MaDoiTac || '', data.TenDoiTac || '', data.MoTaCongViec || '',
        Number(data.SoLuongSanPham) || 0, data.DonViTinh || '', chiPhiTruocThue, data.ThueSuatGiaCong || '0',
        tienThueGiaCong, chiPhiSauThue, data.NgayHenTra || '', data.GhiChu || '')
  ];
  lenh.push(...lenhDoiNam(env, 'GiaCong', phieuCu, data.Ngay || phieuCu.Ngay));
  if (dong.length) lenh.push(...lenhThem(env.DB, 'GiaCongCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))));
  if (maHHHopNhat.length) lenh.push(lenhTinhLaiTon(env.DB, maHHHopNhat));
  await ghiCoKiemTon(env, lenh, dong, !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = maHHHopNhat.length ? await sauKhiGhiKho(env, maHHHopNhat) : {};
  const phieu = await first(env, `SELECT * FROM "GiaCong" WHERE "IDPhieu" = ?1`, idPhieu);
  return { idPhieu, phieu, tonKhoCapNhat };
}

// ================== NHẬP HÀNG LOẠT TỪ BẢNG KÊ / XML ==================
// Giữ đúng hành vi Code.gs (tự tìm/tạo đối tác + hàng hoá, bỏ qua hoá đơn đã có, đánh dấu đã thanh toán),
// nhưng cả 1 lô ghi trong 1 giao dịch, gộp nhiều dòng/câu INSERT để không vượt 50 lệnh D1/request.
const MAX_HOA_DON_MOI_LO = 30;

async function napDoiTac(env) {
  const [kh, ncc, hh] = await env.DB.batch([
    env.DB.prepare(`SELECT "MaKH","TenKH","MST" FROM "KhachHang"`),
    env.DB.prepare(`SELECT "MaNCC","TenNCC","MST" FROM "NhaCungCap"`),
    env.DB.prepare(`SELECT * FROM "HangHoa"`)
  ]);
  return { kh: kh.results, ncc: ncc.results, hh: hh.results };
}

function taoBoTimHoacTao(nap) {
  const khMoi = [], nccMoi = [], hhMoi = [];
  const timDoiTac = (ds, moi, idField, tenField, prefix, mst, ten, them) => {
    const mstChuan = chuanHoaMST(mst), tenChuan = chuanHoaTen(ten);
    let f = mstChuan ? ds.find(r => chuanHoaMST(r.MST) === mstChuan) : null;
    if (!f && tenChuan) f = ds.find(r => chuanHoaTen(r[tenField]) === tenChuan);
    if (f) return f[idField];
    const id = taoId(prefix);
    const row = { [idField]: id, [tenField]: ten || mst || (prefix === 'KH' ? 'Khách hàng chưa rõ tên' : 'Đối tác chưa rõ tên'), MST: mst || '',
      DiaChi: (them && them.diaChi) || '', SDT: (them && them.sdt) || '', Email: (them && them.email) || '', GhiChu: 'Tạo tự động khi nhập dữ liệu lịch sử' };
    ds.push(row); moi.push(row);
    return id;
  };
  const hhTheoTen = {};
  nap.hh.forEach(h => { const k = chuanHoaTen(h.TenHH); if (!(k in hhTheoTen)) hhTheoTen[k] = h; });
  return {
    khMoi, nccMoi, hhMoi,
    kh: (mst, ten, them) => timDoiTac(nap.kh, khMoi, 'MaKH', 'TenKH', 'KH', mst, ten, them),
    ncc: (mst, ten, them) => timDoiTac(nap.ncc, nccMoi, 'MaNCC', 'TenNCC', 'NCC', mst, ten, them),
    hangHoa: (tenHang, dvt, loai, giaBanGoiY, ghiChu) => {
      const k = chuanHoaTen(tenHang);
      if (hhTheoTen[k]) return hhTheoTen[k];
      const h = { MaHH: taoId('HH'), TenHH: tenHang, Loai: loai === 'DichVu' ? 'DichVu' : 'HangHoa', DVT: dvt || '', GiaVonTB: 0,
        GiaBan: Number(giaBanGoiY) || 0, TonKho: 0, TonKhoToiThieu: 0, GhiChu: ghiChu, NgayTao: homNayVN(), DVTNhap: '', HeSoQuyDoi: 0 };
      hhTheoTen[k] = h; nap.hh.push(h); hhMoi.push(h);
      return h;
    },
    hhTheoMa: ma => nap.hh.find(h => h.MaHH === ma)
  };
}

// Dựng dữ liệu 1 phiếu nhập/xuất trong bộ nhớ, đồng thời mô phỏng tồn + giá vốn chạy dần (giống Code.gs xử
// lý tuần tự từng hoá đơn) để giá vốn chụp trên dòng xuất đúng thời điểm, dù cả lô ghi trong 1 giao dịch.
function dungPhieuLo(loai, inv, dongVao, user, moPhong) {
  const idPhieu = taoId(loai === 'xuat' ? 'XB' : 'NK');
  const dong = dongVao.map(({ item, hh, tienThue }) => {
    const d = lapDongCT(item, hh);
    if (tienThue !== undefined) { d.TienThue = tienThue; d.ThanhTienSauThue = d.ThanhTien + tienThue; } // tiền thuế tách từ tổng tiền trên bảng kê
    if (hh && hh.Loai === 'HangHoa') {
      const s = moPhong[hh.MaHH] = moPhong[hh.MaHH] || { ton: Number(hh.TonKho) || 0, gia: Number(hh.GiaVonTB) || 0 };
      if (loai === 'nhap') {
        const donGia = d.SoLuongQuyDoi ? d.ThanhTien / d.SoLuongQuyDoi : 0;
        const tonMoi = s.ton + d.SoLuongQuyDoi;
        s.gia = s.ton > 0 && tonMoi > 0 ? (s.ton * s.gia + d.SoLuongQuyDoi * donGia) / tonMoi : donGia;
        s.ton = tonMoi;
      } else {
        d.GiaVon = Math.round(s.gia);
        s.ton -= d.SoLuongQuyDoi;
      }
    } else if (loai === 'xuat') {
      d.GiaVon = hh ? Number(hh.GiaVonTB) || 0 : 0;
    }
    return { ...d, IDPhieu: idPhieu };
  });
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const tongTien = tongTienTruocThue + tongTienThue;
  const daTT = inv.daThanhToanDu ? tongTien : 0;
  const ts = bayGio();
  const phieu = loai === 'xuat'
    ? { IDPhieu: idPhieu, Ngay: inv.Ngay, MaKH: inv.MaKH, TenKH: inv.TenKH || '', MSTKhachHang: inv.MST || '', SoHDDT: inv.SoHD || '', KyHieuHD: inv.KyHieu || '',
      GhiChu: inv.GhiChu, TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTien, DaThu: daTT,
      TrangThaiHD: inv.SoHD ? 'DaXuat' : 'ChuaXuat', NguoiTao: user.TenDangNhap, Timestamp: ts }
    : { IDPhieu: idPhieu, Ngay: inv.Ngay, MaNCC: inv.MaNCC, TenNCC: inv.TenNCC || '', SoHDMuaVao: inv.SoHD || '', GhiChu: inv.GhiChu,
      TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTien, DaTra: daTT, NguoiTao: user.TenDangNhap, Timestamp: ts };
  const quy = inv.daThanhToanDu
    ? banGhiSoQuy(loai === 'xuat' ? 'Thu' : 'Chi', loai === 'xuat' ? 'BanHang' : 'MuaHang', tongTien, 'TienMat', `${loai === 'xuat' ? 'XuatBan' : 'NhapKho'}:${idPhieu}`, '', user.TenDangNhap,
      // Tiền của hoá đơn cũ ghi vào đúng ngày hoá đơn, không dồn vào quỹ hôm nay.
      inv.Ngay < homNayVN() ? inv.Ngay : homNayVN())
    : null;
  return { loai, phieu, dong, quy };
}

async function ghiLo(env, bo, cacPhieu) {
  const xb = cacPhieu.filter(p => p.loai === 'xuat'), nk = cacPhieu.filter(p => p.loai === 'nhap');
  const maHHs = duyNhat(cacPhieu.flatMap(p => p.dong.map(d => d.MaHH)));
  const lenh = [
    ...lenhThem(env.DB, 'KhachHang', bo.khMoi), ...lenhThem(env.DB, 'NhaCungCap', bo.nccMoi), ...lenhThem(env.DB, 'HangHoa', bo.hhMoi),
    ...lenhThem(env.DB, 'XuatBan', xb.map(p => p.phieu)), ...lenhDanhSo(env, 'XuatBan', xb.map(p => p.phieu)), ...lenhThem(env.DB, 'XuatBanCT', xb.flatMap(p => p.dong)),
    ...lenhThem(env.DB, 'NhapKho', nk.map(p => p.phieu)), ...lenhDanhSo(env, 'NhapKho', nk.map(p => p.phieu)), ...lenhThem(env.DB, 'NhapKhoCT', nk.flatMap(p => p.dong)),
    ...lenhThem(env.DB, 'SoQuy', cacPhieu.map(p => p.quy).filter(Boolean)), ...lenhDanhSo(env, 'SoQuy', cacPhieu.map(p => p.quy).filter(Boolean))
  ];
  if (maHHs.length) lenh.push(lenhTinhLaiTon(env.DB, maHHs));
  if (lenh.length) await env.DB.batch(lenh);
  if (maHHs.length) await tinhLaiGiaVon(env, maHHs);
  return maHHs;
}

async function canhBaoTonAm(env, maHHs) {
  if (!maHHs.length) return [];
  const rows = await allRaw(env, `SELECT "TenHH","TonKho" FROM "HangHoa" WHERE "Loai"='HangHoa' AND "TonKho" < 0 AND "MaHH" IN (SELECT value FROM json_each(?1))`, JSON.stringify(maHHs));
  return rows.map(h => ({ tenHH: h.TenHH, tonKho: Number(h.TonKho) }));
}

// Các hoá đơn đã có trong hệ thống ứng với những số hoá đơn sắp nhập (dùng chung cho nhập chi tiết và nhập lịch sử).
// Phiếu bán / sửa chữa / nhận gia công đã gắn số hoá đơn đều là hoá đơn bán ra của công ty -> bảng kê có lại số đó thì không tạo phiếu bán nữa.
// MST lấy cả trên phiếu lẫn trong danh mục khách (phiếu nhập tay hay để trống ô MST).
async function napHoaDonDaCo(env, dsSoHD) {
  // So trùng theo số HĐ đã chuẩn hoá (bỏ số 0 đầu) — tìm cả phiếu nhập tay trước đó ghi "1794" khi bảng kê ghi "00001794"
  const j = JSON.stringify(duyNhat(dsSoHD.map(x => chuanHoaSoHD(x).replace(/^0+/, ''))));
  const [xbCo, nkCo] = await env.DB.batch([
    env.DB.prepare(`SELECT x."SoHDDT", x."Ngay", x."SoCT", x."IDPhieu", x."TongTienTruocThue" truoc, x."TongTien" tong, x."MSTKhachHang" mst, k."MST" mstDM
        FROM "XuatBan" x LEFT JOIN "KhachHang" k ON k."MaKH" = x."MaKH" WHERE ${SQL_SO_HD_CHUAN('x."SoHDDT"')} IN (SELECT value FROM json_each(?1))
      UNION ALL SELECT s."SoHDDT", s."Ngay", s."SoCT", s."IDPhieu", NULL, NULL, NULL, k."MST"
        FROM "SuaChua" s LEFT JOIN "KhachHang" k ON k."MaKH" = s."MaKH" WHERE ${SQL_SO_HD_CHUAN('s."SoHDDT"')} IN (SELECT value FROM json_each(?1))
      UNION ALL SELECT g."SoHDDT", g."Ngay", g."SoCT", g."IDPhieu", NULL, NULL, NULL, k."MST"
        FROM "GiaCong" g LEFT JOIN "KhachHang" k ON k."MaKH" = g."MaDoiTac" WHERE g."Loai" = 'NhanGiaCongChoKhach' AND ${SQL_SO_HD_CHUAN('g."SoHDDT"')} IN (SELECT value FROM json_each(?1))`).bind(j),
    env.DB.prepare(`SELECT n."SoHDMuaVao" SoHDDT, n."Ngay", n."SoCT", n."IDPhieu", n."TongTienTruocThue" truoc, n."TongTien" tong, c."MST" mstDM
        FROM "NhapKho" n LEFT JOIN "NhaCungCap" c ON c."MaNCC" = n."MaNCC" WHERE ${SQL_SO_HD_CHUAN('n."SoHDMuaVao"')} IN (SELECT value FROM json_each(?1))`).bind(j)
  ]);
  const o = { keyXuat: new Set(), keyNhap: new Set(), phieu: { xuat: new Map(), nhap: new Map() } };
  for (const [loai, ds] of [['xuat', xbCo.results], ['nhap', nkCo.results]]) {
    for (const r of ds) {
      const msts = duyNhat([chuanHoaMST(r.mst), chuanHoaMST(r.mstDM)]);
      msts.forEach(m => (loai === 'xuat' ? o.keyXuat : o.keyNhap).add(khoaHoaDon(r.SoHDDT, m, r.Ngay)));
      if (loai === 'nhap' && !msts.length) o.keyNhap.add(khoaHoaDon(r.SoHDDT, '', r.Ngay));
      const k = khoaHoaDon(r.SoHDDT, '', r.Ngay);
      if (!o.phieu[loai].has(k)) o.phieu[loai].set(k, []);
      o.phieu[loai].get(k).push({ ...r, coMST: !!msts.length });
    }
  }
  // Hoá đơn của việc trả hàng (do bên bán điều chỉnh hoặc bên mua lập) đã ghi trên phiếu Trả hàng -> không tạo thêm phiếu bán/nhập,
  // nếu không hàng và tiền bị trừ 2 lần.
  (await allRaw(env, `SELECT t."SoHD", t."Ngay", COALESCE(k."MST", n."MST", x."MSTKhachHang", '') mst FROM "TraHang" t
      LEFT JOIN "KhachHang" k ON t."Loai" = 'TraBan' AND k."MaKH" = t."MaDoiTac" LEFT JOIN "NhaCungCap" n ON t."Loai" = 'TraMua' AND n."MaNCC" = t."MaDoiTac"
      LEFT JOIN "XuatBan" x ON x."IDPhieu" = t."IDPhieuGoc" WHERE ${SQL_SO_HD_CHUAN('t."SoHD"')} IN (SELECT value FROM json_each(?1))`, j))
    .forEach(r => { const k = khoaHoaDon(r.SoHD, r.mst, r.Ngay); o.keyXuat.add(k); o.keyNhap.add(k); });
  return o;
}
// Cùng số, cùng năm nhưng một bên không có MST nên khoá không khớp: khớp tiền thì là một hoá đơn ('TRUNG').
// Hoá đơn bán ra do chính công ty đánh số nên cùng số mà khác tiền thì để người dùng quyết, không tự ghi thêm.
function timTrungKhacMST(daCo, loai, soHD, mst, ngay, truocThue, tongTien) {
  const ds = (daCo.phieu[loai].get(khoaHoaDon(soHD, '', ngay)) || []).filter(r => !chuanHoaMST(mst) || !r.coMST);
  if (!ds.length) return '';
  const khop = (x, y) => x !== null && x !== undefined && y !== undefined && Math.abs(Number(x) - y) <= 10;
  if (ds.some(r => khop(r.truoc, truocThue) || khop(r.tong, tongTien))) return 'TRUNG';
  if (loai !== 'xuat') return '';
  return `NGHI_TRUNG: phiếu ${soCT(ds[0])} đã ghi số hoá đơn này nhưng không có MST khách để so, nên chưa nhập. Nếu là một hoá đơn thì không cần nhập nữa; nếu khác thì sửa số hoá đơn trên phiếu đó rồi nhập lại`;
}

async function importChiTietBKMVBR(env, invoices, user) {
  if (!invoices || !invoices.length) throw loi('KHONG_CO_DU_LIEU');
  if (invoices.length > MAX_HOA_DON_MOI_LO) throw loi(`LO_QUA_LON: tối đa ${MAX_HOA_DON_MOI_LO} hoá đơn mỗi lần gửi`);
  const sorted = invoices.slice().sort((a, b) => String(a.ngay || '').localeCompare(String(b.ngay || '')));
  const khoa = await docNgayKhoa(env);
  const daCo = await napHoaDonDaCo(env, sorted.map(i => i.soHD));
  const { keyXuat, keyNhap } = daCo;
  const nap = await napDoiTac(env);
  const bo = taoBoTimHoacTao(nap);
  const moPhong = {};
  const cacPhieu = [];
  let daTonTai = 0; const loiDs = []; const canhBaoDonVi = []; const dsDaTonTai = [];
  for (const inv of sorted) {
    if (inv.loai !== 'xuat' && inv.loai !== 'nhap') { loiDs.push({ soHD: inv.soHD, error: 'LOAI_KHONG_HOP_LE: hoá đơn không xác định được là mua vào hay bán ra, đã bỏ qua' }); continue; }
    if (chuanHoaMST(inv.mst) === chuanHoaMST(MST_CONG_TY)) { loiDs.push({ soHD: inv.soHD, error: `MST_TRUNG_CONG_TY: MST đối tác trùng với MST công ty (${MST_CONG_TY}) - dữ liệu có vấn đề, đã bỏ qua` }); continue; }
    try { kiemNgayChungTu(inv.ngay, 'ngày hoá đơn'); } catch (e) { loiDs.push({ soHD: inv.soHD, error: e.message }); continue; }
    const key = khoaHoaDon(inv.soHD, inv.mst, inv.ngay);
    if (thuocKyKhoa(inv.ngay, khoa) && !(inv.loai === 'xuat' ? keyXuat : keyNhap).has(key)) { loiDs.push({ soHD: inv.soHD, error: `DA_KHOA_SO: sổ đã khoá đến hết ngày ${ngayVN(khoa)}, hoá đơn ngày ${ngayVN(inv.ngay)} không nhập được` }); continue; }
    if ((inv.loai === 'xuat' ? keyXuat : keyNhap).has(key)) { daTonTai++; dsDaTonTai.push({ soHD: inv.soHD, ngay: inv.ngay, doiTac: inv.tenDoiTac || '' }); continue; }
    if (!inv.items || !inv.items.length) { loiDs.push({ soHD: inv.soHD, error: 'KHONG_CO_MAT_HANG' }); continue; }
    const trung = timTrungKhacMST(daCo, inv.loai, inv.soHD, inv.mst, inv.ngay, tong(inv.items, it => (Number(it.soLuong) || 0) * (Number(it.donGia) || 0)));
    if (trung === 'TRUNG') { daTonTai++; dsDaTonTai.push({ soHD: inv.soHD, ngay: inv.ngay, doiTac: inv.tenDoiTac || '' }); continue; }
    if (trung) { loiDs.push({ soHD: inv.soHD, error: trung }); continue; }
    const them = { diaChi: inv.diaChiDoiTac, sdt: inv.sdtDoiTac, email: inv.emailDoiTac };
    const dongVao = inv.items.map(it => {
      const hh = bo.hangHoa(it.tenHang, it.dvt, it.loaiHangHoa, inv.loai === 'xuat' ? it.donGia : undefined, 'Tạo tự động khi nhập chi tiết bảng kê BKMV/BKBR');
      // ĐVT trên hoá đơn trùng "Đơn vị nhập lớn" của mặt hàng (VD hoá đơn ghi Cuộn, danh mục 1 Cuộn = 100 Mét)
      // -> tự nhân hệ số. Trước đây bỏ qua ĐVT hoá đơn nên 1 Cuộn bị ghi thành 1 Mét.
      const dvtHD = String(it.dvt || '').trim();
      const coDonViLon = hh.Loai === 'HangHoa' && hh.DVTNhap && Number(hh.HeSoQuyDoi) > 0;
      const laDonViLon = !!(coDonViLon && dvtHD && chuanHoaTen(dvtHD) === chuanHoaTen(hh.DVTNhap));
      if (coDonViLon && dvtHD && !laDonViLon && chuanHoaTen(dvtHD) !== chuanHoaTen(hh.DVT)) {
        canhBaoDonVi.push({ soHD: inv.soHD, tenHH: hh.TenHH, dvtHoaDon: dvtHD, dvt: hh.DVT, dvtNhap: hh.DVTNhap });
      }
      return { item: { MaHH: hh.MaHH, TenHH: it.tenHang, SoLuong: it.soLuong, DonGia: it.donGia, ThueSuat: it.thueSuat,
        DVT: dvtHD, DonViDaChon: laDonViLon ? 'nhap' : 'goc' }, hh };
    });
    const chung = { Ngay: inv.ngay, SoHD: inv.soHD, KyHieu: inv.kyHieu || '', MST: inv.mst, daThanhToanDu: !!inv.daThanhToanDu };
    if (inv.loai === 'xuat') {
      cacPhieu.push(dungPhieuLo('xuat', { ...chung, MaKH: bo.kh(inv.mst, inv.tenDoiTac, them), TenKH: inv.tenDoiTac, GhiChu: 'Nhập chi tiết từ bảng kê BKBR' }, dongVao, user, moPhong));
      keyXuat.add(key);
    } else {
      cacPhieu.push(dungPhieuLo('nhap', { ...chung, MaNCC: bo.ncc(inv.mst, inv.tenDoiTac, them), TenNCC: inv.tenDoiTac, GhiChu: 'Nhập chi tiết từ bảng kê BKMV' }, dongVao, user, moPhong));
      keyNhap.add(key);
    }
  }
  const maHHs = await ghiLo(env, bo, cacPhieu);
  return { thanhCong: cacPhieu.length, daTonTai, dsDaTonTai, tongSo: invoices.length, loi: loiDs, canhBaoTonKhoAm: await canhBaoTonAm(env, maHHs), canhBaoDonVi };
}

// Tách tổng tiền trên bảng kê thành tiền hàng + thuế: ưu tiên cột trước thuế / cột thuế của file, sau đến thuế suất người dùng chọn.
// Trước đây ghi cả tiền thuế vào tiền hàng nên doanh thu, lãi và giá vốn đều bị cộng thêm phần thuế.
function tachThueLichSu(it) {
  const tongTien = Math.round(Number(it.TongTien));
  if (!Number.isFinite(tongTien)) throw loi('SO_TIEN_KHONG_HOP_LE: tổng tiền không đọc được');
  const co = v => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));
  const thueSuat = String(it.ThueSuat || '').trim();
  let thue = 0;
  if (co(it.TienThue)) thue = Math.round(Number(it.TienThue));
  else if (co(it.TruocThue) && Number(it.TruocThue) !== 0) thue = tongTien - Math.round(Number(it.TruocThue));
  else if (parseFloat(thueSuat) > 0) thue = tongTien - Math.round(tongTien * 100 / (100 + parseFloat(thueSuat)));
  if (Math.abs(thue) > Math.abs(tongTien)) throw loi('TIEN_THUE_KHONG_HOP_LY: tiền thuế lớn hơn tổng tiền, kiểm tra lại cột đã chọn');
  const truoc = tongTien - thue;
  const nhan = parseFloat(thueSuat) > 0 ? String(parseFloat(thueSuat)) : (thue && truoc ? String(Math.round(thue / truoc * 100)) : (thueSuat === 'KCT' ? 'KCT' : '0'));
  return { tongTien, thue, truoc, thueSuat: nhan };
}
async function importLichSuTuBangKe(env, items, user) {
  if (!items || !items.length) throw loi('KHONG_CO_DU_LIEU');
  if (items.length > MAX_HOA_DON_MOI_LO) throw loi(`LO_QUA_LON: tối đa ${MAX_HOA_DON_MOI_LO} hoá đơn mỗi lần gửi`);
  const nap = await napDoiTac(env);
  const bo = taoBoTimHoacTao(nap);
  // Hàng hoá giữ chỗ cho dữ liệu lịch sử chưa tách chi tiết (giống ensurePlaceholderHangHoa của Code.gs)
  let placeholder = bo.hhTheoMa('HH-LICHSU');
  if (!placeholder) {
    placeholder = { MaHH: 'HH-LICHSU', TenHH: 'Hàng hoá/dịch vụ theo hoá đơn (dữ liệu lịch sử, chưa tách chi tiết)', Loai: 'DichVu', DVT: 'lần',
      GiaVonTB: 0, GiaBan: 0, TonKho: 0, TonKhoToiThieu: 0, GhiChu: 'Tạo tự động khi nhập dữ liệu lịch sử từ bảng kê Excel — bổ sung chi tiết thật sau bằng XML nếu cần',
      NgayTao: homNayVN(), DVTNhap: '', HeSoQuyDoi: 0 };
    nap.hh.push(placeholder); bo.hhMoi.push(placeholder);
  }
  const moPhong = {}; const cacPhieu = []; const loiDs = []; let daTonTai = 0;
  const khoa = await docNgayKhoa(env);
  const daCo = await napHoaDonDaCo(env, items.map(it => it.SoHDDT));
  for (const it of items) {
    try {
      const loai = it.loai === 'xuat' ? 'xuat' : it.loai === 'nhap' ? 'nhap' : '';
      if (!loai) throw loi('LOAI_KHONG_HOP_LE: không xác định được là mua vào hay bán ra');
      if (!String(it.SoHDDT || '').trim()) throw loi('THIEU_SO_HOA_DON');
      kiemNgayChungTu(it.Ngay, 'ngày hoá đơn');
      if (chuanHoaMST(it.MST) && chuanHoaMST(it.MST) === chuanHoaMST(MST_CONG_TY)) throw loi(`MST_TRUNG_CONG_TY: MST đối tác trùng với MST công ty (${MST_CONG_TY})`);
      const t = tachThueLichSu(it);
      const key = khoaHoaDon(it.SoHDDT, it.MST, it.Ngay), daNhap = loai === 'xuat' ? daCo.keyXuat : daCo.keyNhap;
      if (daNhap.has(key)) { daTonTai++; continue; }
      const trung = timTrungKhacMST(daCo, loai, it.SoHDDT, it.MST, it.Ngay, t.truoc, t.tongTien);
      if (trung === 'TRUNG') { daTonTai++; continue; }
      if (trung) throw loi(trung);
      if (thuocKyKhoa(it.Ngay, khoa)) throw loi(`DA_KHOA_SO: sổ đã khoá đến hết ngày ${ngayVN(khoa)}, hoá đơn ngày ${ngayVN(it.Ngay)} không nhập được`);
      const dongVao = [{ item: { MaHH: 'HH-LICHSU', TenHH: 'Hàng hoá/dịch vụ theo hoá đơn (dữ liệu lịch sử)', SoLuong: 1, DonGia: t.truoc, ThueSuat: t.thueSuat }, hh: placeholder, tienThue: t.thue }];
      const chung = { Ngay: it.Ngay, SoHD: it.SoHDDT, KyHieu: it.KyHieuHD, MST: it.MST, daThanhToanDu: !!it.daThanhToanDu, GhiChu: 'Nhập từ dữ liệu lịch sử (bảng kê Excel)' };
      if (loai === 'xuat') cacPhieu.push(dungPhieuLo('xuat', { ...chung, MaKH: bo.kh(it.MST, it.TenDoiTac), TenKH: it.TenDoiTac }, dongVao, user, moPhong));
      else cacPhieu.push(dungPhieuLo('nhap', { ...chung, MaNCC: bo.ncc(it.MST, it.TenDoiTac), TenNCC: it.TenDoiTac }, dongVao, user, moPhong));
      daNhap.add(key);
    } catch (e) { loiDs.push({ soHD: it.SoHDDT, doiTac: it.TenDoiTac, error: e.message }); }
  }
  await ghiLo(env, bo, cacPhieu);
  return { thanhCong: cacPhieu.length, daTonTai, tongSo: items.length, loi: loiDs };
}

// ================== DASHBOARD & BÁO CÁO ==================
const TRUOC_THUE = `COALESCE("TongTienTruocThue","TongTien",0)`;
const GC_TRUOC_THUE = `COALESCE("ChiPhiGiaCongTruocThue","ChiPhiGiaCong",0)`;
// Còn nợ của 1 phiếu = tổng tiền - hàng đã trả lại - đã thu/đã trả. Âm = đang thu/trả dư (thường là chờ hoàn tiền hàng trả).
const NO_BAN = `(COALESCE("TongTien",0) - COALESCE("TienTraLai",0) - COALESCE("DaThu",0))`;
const NO_MUA = `(COALESCE("TongTien",0) - COALESCE("TienTraLai",0) - COALESCE("DaTra",0))`;
// Phiếu bán chưa xuất hoá đơn; phiếu đã bị trả lại toàn bộ thì không còn gì để xuất.
const CHUA_XUAT_HD = `(COALESCE("TrangThaiHD",'') <> 'DaXuat' AND NOT (COALESCE("TienTraLai",0) > 0 AND COALESCE("TienTraLai",0) >= COALESCE("TongTien",0)))`;
// Doanh thu / tiền nhập / giá vốn THUẦN: hàng trả lại ghi giảm vào đúng ngày trả (không sửa ngược kỳ đã bán). la = 1 là phiếu bán/nhập.
const BAN_THUAN = `(SELECT "Ngay" ngay, ${TRUOC_THUE} v, COALESCE("TongTienThue",0) thue, 1 la FROM "XuatBan"
  UNION ALL SELECT "Ngay", -COALESCE("TongTienTruocThue",0), -COALESCE("TongTienThue",0), 0 FROM "TraHang" WHERE "Loai" = 'TraBan')`;
const NHAP_THUAN = `(SELECT "Ngay" ngay, ${TRUOC_THUE} v, COALESCE("TongTienThue",0) thue, 1 la FROM "NhapKho"
  UNION ALL SELECT "Ngay", -COALESCE("TongTienTruocThue",0), -COALESCE("TongTienThue",0), 0 FROM "TraHang" WHERE "Loai" = 'TraMua')`;
const GIA_VON_BAN = `(SELECT h."Ngay" ngay, COALESCE(c."SoLuongQuyDoi", c."SoLuong", 0) * COALESCE(c."GiaVon",0) v FROM "XuatBanCT" c JOIN "XuatBan" h ON h."IDPhieu" = c."IDPhieu"
  UNION ALL SELECT h."Ngay", -COALESCE(c."SoLuongQuyDoi",0) * COALESCE(c."GiaVon",0) FROM "TraHangCT" c JOIN "TraHang" h ON h."IDPhieu" = c."IDPhieu" WHERE h."Loai" = 'TraBan')`;
// Giá vốn linh kiện sửa chữa + vật tư gia công đã xuất kho (phiếu huỷ trả linh kiện về nên số lượng quy đổi = 0).
const GIA_VON_VT = `(SELECT h."Ngay" ngay, COALESCE(c."SoLuongQuyDoi", c."SoLuong", 0) * COALESCE(c."GiaVon",0) v FROM "SuaChuaCT" c JOIN "SuaChua" h ON h."IDPhieu" = c."IDPhieu"
  UNION ALL SELECT h."Ngay", COALESCE(c."SoLuongQuyDoi", c."SoLuong", 0) * COALESCE(c."GiaVon",0) FROM "GiaCongCT" c JOIN "GiaCong" h ON h."IDPhieu" = c."IDPhieu")`;
// Phiếu sửa chữa đã huỷ không còn doanh thu, công nợ.
const SC_CON = `COALESCE("TrangThai",'') <> 'Huy'`;

// Lùi N ngày so với hôm nay (giờ VN), trả 'YYYY-MM-DD'.
function ngayLuiVN(soNgay) {
  const d = new Date(homNayVN() + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - soNgay);
  return d.toISOString().slice(0, 10);
}
const SO_NGAY_NO_MAC_DINH = 30; // khi Cài đặt chưa khai số ngày nợ chung
const SO_NGAY_BAO_GIA_CHO = 7; // báo giá "Đã gửi khách" quá 7 ngày chưa có phản hồi

async function getDashboard(env) {
  const thang = thangVN();
  const thangDau = thangVN(-11); // chuỗi 12 tháng gần nhất (gồm tháng này)
  const hanBaoGia = ngayLuiVN(SO_NGAY_BAO_GIA_CHO);
  const db = env.DB;
  // Các khoản còn nợ của khách (bán hàng + sửa chữa + nhận gia công)
  const PHAI_THU = `SELECT 'Bán hàng' loai, "Ngay" ngay, COALESCE(NULLIF("TenKH",''),'Khách lẻ') doiTac, ${NO_BAN} no FROM "XuatBan"
                    UNION ALL SELECT 'Sửa chữa', "Ngay", COALESCE(NULLIF("TenKH",''),'Khách lẻ'), COALESCE("TongTien",0) - COALESCE("DaThu",0) FROM "SuaChua" WHERE ${SC_CON}
                    UNION ALL SELECT 'Gia công', "Ngay", COALESCE(NULLIF("TenDoiTac",''),'Khách lẻ'), COALESCE("ChiPhiGiaCong",0) - COALESCE("DaThu",0) FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach'`;
  const r = await db.batch([
    db.prepare(`SELECT COALESCE(SUM(v),0) v, COALESCE(SUM(la),0) n FROM ${BAN_THUAN} WHERE substr(ngay,1,7) = ?1`).bind(thang),
    db.prepare(`SELECT COALESCE(SUM(${TRUOC_THUE}),0) v FROM "SuaChua" WHERE substr("Ngay",1,7) = ?1 AND ${SC_CON}`).bind(thang),
    db.prepare(`SELECT COALESCE(SUM(v),0) v FROM ${NHAP_THUAN} WHERE substr(ngay,1,7) = ?1`).bind(thang),
    // Phải thu gồm cả "Nhận gia công cho khách" (bản GAS quên phần này nên số Tổng quan lệch với tab Công nợ)
    // Chỉ cộng phiếu còn nợ (> 0) như tab Công nợ: phiếu thu dư / chờ hoàn tiền không được bù vào nợ của khách khác.
    db.prepare(`SELECT COALESCE(SUM(no),0) v FROM (${PHAI_THU}) WHERE no > 0`),
    db.prepare(`SELECT COALESCE(SUM(no),0) v FROM (SELECT ${NO_MUA} no FROM "NhapKho"
                  UNION ALL SELECT COALESCE("ChiPhiGiaCong",0) - COALESCE("DaTra",0) FROM "GiaCong" WHERE "Loai" = 'ThueNgoaiGiaCong') WHERE no > 0`),
    db.prepare(`SELECT * FROM "HangHoa" WHERE "Loai" = 'HangHoa' AND COALESCE("TonKho",0) <= COALESCE("TonKhoToiThieu",0) ORDER BY rowid`),
    db.prepare(`SELECT COALESCE(SUM("Loai" = 'HangHoa'),0) hh, COALESCE(SUM("Loai" = 'DichVu'),0) dv FROM "HangHoa"`),
    db.prepare(`SELECT (SELECT COUNT(*) FROM "XuatBan" WHERE ${CHUA_XUAT_HD})
                     + (SELECT COUNT(*) FROM "SuaChua" WHERE COALESCE("TrangThaiHD",'') <> 'DaXuat' AND "TrangThai" = 'DaGiaoTra') v`),
    db.prepare(`SELECT COUNT(*) v FROM "SuaChua" WHERE "TrangThai" IN ('TiepNhan','DangSua','ChoLinhKien')`),
    db.prepare(`SELECT COUNT(*) v FROM "GiaCong" WHERE "TrangThai" IN ('TiepNhan','DangGiaCong')`),
    // ---- chuỗi 12 tháng: doanh thu, giá vốn, nhập kho theo tháng (10..15) ----
    db.prepare(`SELECT substr(ngay,1,7) t, COALESCE(SUM(v),0) v FROM ${BAN_THUAN} WHERE substr(ngay,1,7) >= ?1 GROUP BY t`).bind(thangDau),
    db.prepare(`SELECT substr("Ngay",1,7) t, COALESCE(SUM(${TRUOC_THUE}),0) v FROM "SuaChua" WHERE substr("Ngay",1,7) >= ?1 AND ${SC_CON} GROUP BY t`).bind(thangDau),
    db.prepare(`SELECT substr("Ngay",1,7) t, COALESCE(SUM(${GC_TRUOC_THUE}),0) v FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach' AND substr("Ngay",1,7) >= ?1 GROUP BY t`).bind(thangDau),
    db.prepare(`SELECT substr(ngay,1,7) t, COALESCE(SUM(v),0) v FROM ${GIA_VON_BAN} WHERE substr(ngay,1,7) >= ?1 GROUP BY t`).bind(thangDau),
    db.prepare(`SELECT substr("Ngay",1,7) t, COALESCE(SUM(${GC_TRUOC_THUE}),0) v FROM "GiaCong" WHERE "Loai" = 'ThueNgoaiGiaCong' AND substr("Ngay",1,7) >= ?1 GROUP BY t`).bind(thangDau),
    db.prepare(`SELECT substr(ngay,1,7) t, COALESCE(SUM(v),0) v FROM ${NHAP_THUAN} WHERE substr(ngay,1,7) >= ?1 GROUP BY t`).bind(thangDau),
    // ---- "cần xử lý" (16..17) ----
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(COALESCE("TongTien",0) - COALESCE("TienTraLai",0)),0) v FROM "XuatBan" WHERE ${CHUA_XUAT_HD}`),
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(COALESCE("TongTien",0)),0) v FROM "BaoGia" WHERE "TrangThai" = 'DaGui' AND "Ngay" <= ?1`).bind(hanBaoGia),
    db.prepare(`SELECT substr(ngay,1,7) t, COALESCE(SUM(v),0) v FROM ${GIA_VON_VT} WHERE substr(ngay,1,7) >= ?1 GROUP BY t`).bind(thangDau) // 18
  ]);
  const quaHan = (await getCongNo(env)).phaiThu.filter(x => x.soNgayQua > 0).sort((a, b) => b.soNgayQua - a.soNgayQua || b.conNo - a.conNo);
  const v = i => Number(r[i].results[0].v) || 0;
  const theoThang = i => { const m = {}; r[i].results.forEach(x => { m[x.t] = Number(x.v) || 0; }); return m; };
  const [xb, sc, gcThu, giaVon, gcTra, nhap, vatTu] = [10, 11, 12, 13, 14, 15, 18].map(theoThang);
  const chuoi12Thang = [];
  for (let k = -11; k <= 0; k++) {
    const t = thangVN(k);
    const doanhThu = (xb[t] || 0) + (sc[t] || 0) + (gcThu[t] || 0);
    chuoi12Thang.push({ thang: t, doanhThu, loiNhuan: doanhThu - ((giaVon[t] || 0) + (vatTu[t] || 0) + (gcTra[t] || 0)), nhapKho: nhap[t] || 0 });
  }
  const namHienTai = thang.slice(0, 4);
  const thangNay = chuoi12Thang[11];
  return {
    // doanh thu tháng này tính cả gia công (khớp tab Báo cáo)
    doanhThuThangNay: thangNay.doanhThu, nhapKhoThangNay: v(2), congNoPhaiThu: v(3), congNoPhaiTra: v(4),
    soLuongHangHoa: Number(r[6].results[0].hh) || 0, soLuongDichVu: Number(r[6].results[0].dv) || 0,
    hangSapHet: r[5].results.map(chuanHoaDong), soHoaDonChuaXuat: v(7),
    soPhieuXuatThangNay: Number(r[0].results[0].n) || 0, suaChuaDangXuLy: v(8), giaCongDangXuLy: v(9),
    chuoi12Thang, namHienTai,
    doanhThuNam: chuoi12Thang.filter(m => m.thang.startsWith(namHienTai)).reduce((s, m) => s + m.doanhThu, 0),
    soThangDaQuaTrongNam: Number(thang.slice(5, 7)),
    tienChuaXuatHD: v(16),
    noQuaHan: { so: quaHan.length, tong: tong(quaHan, x => x.conNo), ds: quaHan.slice(0, 5).map(x => ({ loai: x.loai, ngay: x.ngay, han: x.han, soNgayQua: x.soNgayQua, doiTac: x.doiTac, conNo: x.conNo })) },
    baoGiaCho: { soNgay: SO_NGAY_BAO_GIA_CHO, so: Number(r[17].results[0].n) || 0, tong: Number(r[17].results[0].v) || 0 }
  };
}

async function getBaoCaoDoanhThu(env, tuNgay, denNgay) {
  tuNgay = tuNgay || ''; denNgay = denNgay || '9999-12-31';
  const db = env.DB;
  const trongKy = `"Ngay" >= ?1 AND "Ngay" <= ?2`;
  const r = await db.batch([
    // Đã trừ hàng khách trả trong kỳ; tl = riêng phần trả lại (số dương) để hiện thành dòng
    db.prepare(`SELECT COALESCE(SUM(v),0) dt, COALESCE(SUM(thue),0) thue, COALESCE(SUM(la),0) n, COALESCE(SUM(CASE WHEN la = 0 THEN -v END),0) tl FROM ${BAN_THUAN} WHERE ngay >= ?1 AND ngay <= ?2`).bind(tuNgay, denNgay),
    // Giá vốn = số lượng ĐÃ QUY ĐỔI x giá vốn/đơn vị chính (bản GAS nhân SoLuong gốc -> sai khi bán theo Cuộn)
    db.prepare(`SELECT COALESCE(SUM(v),0) v FROM ${GIA_VON_BAN} WHERE ngay >= ?1 AND ngay <= ?2`).bind(tuNgay, denNgay),
    db.prepare(`SELECT COALESCE(SUM(${TRUOC_THUE}),0) dt, COALESCE(SUM("TongTienThue"),0) thue, COUNT(*) n FROM "SuaChua" WHERE ${trongKy} AND ${SC_CON}`).bind(tuNgay, denNgay),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN "Loai"='NhanGiaCongChoKhach' THEN ${GC_TRUOC_THUE} END),0) thu,
                       COALESCE(SUM(CASE WHEN "Loai"='ThueNgoaiGiaCong' THEN ${GC_TRUOC_THUE} END),0) tra,
                       COALESCE(SUM(CASE WHEN "Loai"='NhanGiaCongChoKhach' THEN COALESCE("TienThueGiaCong",0) END),0) thueRa,
                       COALESCE(SUM(CASE WHEN "Loai"='ThueNgoaiGiaCong' THEN COALESCE("TienThueGiaCong",0) END),0) thueVao,
                       COUNT(*) n FROM "GiaCong" WHERE ${trongKy}`).bind(tuNgay, denNgay),
    db.prepare(`SELECT COALESCE(SUM(v),0) v, COALESCE(SUM(thue),0) thue, COALESCE(SUM(la),0) n, COALESCE(SUM(CASE WHEN la = 0 THEN -v END),0) tl FROM ${NHAP_THUAN} WHERE ngay >= ?1 AND ngay <= ?2`).bind(tuNgay, denNgay),
    db.prepare(`SELECT c.ten, SUM(c.sl) soLuong, SUM(c.tien) doanhThu, COALESCE(MAX(NULLIF(hh."DVT",'')), MAX(NULLIF(c.dvt,'')), '') dvt FROM (
                  SELECT c."TenHH" ten, c."MaHH" ma, c."DVT" dvt, COALESCE(c."SoLuongQuyDoi", c."SoLuong", 0) sl, COALESCE(c."ThanhTien",0) tien
                    FROM "XuatBanCT" c JOIN "XuatBan" h ON h."IDPhieu" = c."IDPhieu" WHERE h."Ngay" >= ?1 AND h."Ngay" <= ?2
                  UNION ALL SELECT c."TenHH", c."MaHH", c."DVT", -COALESCE(c."SoLuongQuyDoi",0), -COALESCE(c."ThanhTien",0)
                    FROM "TraHangCT" c JOIN "TraHang" h ON h."IDPhieu" = c."IDPhieu" WHERE h."Loai" = 'TraBan' AND h."Ngay" >= ?1 AND h."Ngay" <= ?2
                ) c LEFT JOIN "HangHoa" hh ON hh."MaHH" = c.ma GROUP BY c.ten ORDER BY doanhThu DESC LIMIT 10`).bind(tuNgay, denNgay),
    db.prepare(`SELECT ten, SUM(tien) doanhThu, SUM(la) soLanMua FROM (
                  SELECT COALESCE(NULLIF("TenKH",''),'Khách lẻ') ten, ${TRUOC_THUE} tien, 1 la FROM "XuatBan" WHERE ${trongKy}
                  UNION ALL SELECT COALESCE(NULLIF("TenDoiTac",''),'Khách lẻ'), -COALESCE("TongTienTruocThue",0), 0 FROM "TraHang" WHERE "Loai" = 'TraBan' AND ${trongKy}
                  UNION ALL SELECT COALESCE(NULLIF("TenKH",''),'Khách lẻ'), ${TRUOC_THUE}, 1 FROM "SuaChua" WHERE ${trongKy} AND ${SC_CON}
                  UNION ALL SELECT COALESCE(NULLIF("TenDoiTac",''),'Khách lẻ'), ${GC_TRUOC_THUE}, 1 FROM "GiaCong" WHERE "Loai"='NhanGiaCongChoKhach' AND ${trongKy}
                ) GROUP BY ten ORDER BY doanhThu DESC LIMIT 10`).bind(tuNgay, denNgay),
    db.prepare(`SELECT COALESCE(SUM(v),0) v FROM ${GIA_VON_VT} WHERE ngay >= ?1 AND ngay <= ?2`).bind(tuNgay, denNgay),
    // Chi phí hoạt động = khoản chi ghi tay ở Sổ quỹ (không gắn phiếu hàng), theo ngày chi.
    db.prepare(`SELECT "NhomMuc" n, SUM("SoTien") v FROM "SoQuy" WHERE "Loai" = 'Chi' AND COALESCE("NguonGoc",'') IN ('','TuDo') AND ${trongKy} GROUP BY "NhomMuc"`).bind(tuNgay, denNgay)
  ]);
  const g = (i, k) => Number(r[i].results[0][k]) || 0;
  const doanhThuBanHang = g(0, 'dt'), giaVonBanHang = g(1, 'v'), doanhThuSuaChua = g(2, 'dt');
  const doanhThuGiaCongThu = g(3, 'thu'), chiPhiGiaCongTra = g(3, 'tra');
  const doanhThu = doanhThuBanHang + doanhThuSuaChua + doanhThuGiaCongThu;
  const giaVonVatTu = g(7, 'v');
  const loiNhuanGop = doanhThu - (giaVonBanHang + giaVonVatTu + chiPhiGiaCongTra);
  const chi = {}; r[8].results.forEach(x => { chi[x.n || 'ChiKhac'] = (chi[x.n || 'ChiKhac'] || 0) + (Number(x.v) || 0); });
  const chiMuaHang = chi.MuaHang || 0; delete chi.MuaHang; // tiền mua hàng đã nằm trong giá vốn, không trừ lần nữa
  const tongChiPhi = tong(Object.values(chi), v => v);
  return {
    chiPhiTheoNhom: chi, tongChiPhi, chiMuaHang, loiNhuanRong: loiNhuanGop - tongChiPhi,
    doanhThu, doanhThuBanHang, doanhThuSuaChua, doanhThuGiaCongThu,
    giaVonBanHang, giaVonVatTu, chiPhiGiaCongTra, loiNhuanGop, tongNhap: g(4, 'v'),
    hangBanTraLai: g(0, 'tl'), hangMuaTraLai: g(4, 'tl'), // đã trừ sẵn trong doanh thu / tổng nhập ở trên
    thueDauRa: g(0, 'thue') + g(2, 'thue') + g(3, 'thueRa'),
    thueDauVao: g(4, 'thue') + g(3, 'thueVao'),
    soPhieuXuat: g(0, 'n'), soPhieuNhap: g(4, 'n'), soPhieuSuaChua: g(2, 'n'), soPhieuGiaCong: g(3, 'n'),
    topBanChay: r[5].results.map(x => ({ ten: x.ten == null ? '' : x.ten, soLuong: Math.round((Number(x.soLuong) || 0) * 10000) / 10000, doanhThu: Number(x.doanhThu) || 0, dvt: x.dvt || '' })),
    topKhachHang: r[6].results.map(x => ({ ten: x.ten, doanhThu: Number(x.doanhThu) || 0, soLanMua: Number(x.soLanMua) || 0 }))
  };
}

async function getSoSanhThangHienTai(env) {
  const thangNay = thangVN(0), thangTruoc = thangVN(-1);
  const tinhThang = async thang => {
    const db = env.DB;
    const r = await db.batch([
      db.prepare(`SELECT COALESCE(SUM(v),0) v, COALESCE(SUM(la),0) n FROM ${BAN_THUAN} WHERE substr(ngay,1,7) = ?1`).bind(thang),
      db.prepare(`SELECT COALESCE(SUM(${TRUOC_THUE}),0) v FROM "SuaChua" WHERE substr("Ngay",1,7) = ?1 AND ${SC_CON}`).bind(thang),
      db.prepare(`SELECT COALESCE(SUM(CASE WHEN "Loai"='NhanGiaCongChoKhach' THEN ${GC_TRUOC_THUE} END),0) thu,
                         COALESCE(SUM(CASE WHEN "Loai"='ThueNgoaiGiaCong' THEN ${GC_TRUOC_THUE} END),0) tra FROM "GiaCong" WHERE substr("Ngay",1,7) = ?1`).bind(thang),
      db.prepare(`SELECT COALESCE(SUM(v),0) v FROM ${GIA_VON_BAN} WHERE substr(ngay,1,7) = ?1`).bind(thang),
      db.prepare(`SELECT COALESCE(SUM(v),0) v FROM ${GIA_VON_VT} WHERE substr(ngay,1,7) = ?1`).bind(thang)
    ]);
    const doanhThu = (Number(r[0].results[0].v) || 0) + (Number(r[1].results[0].v) || 0) + (Number(r[2].results[0].thu) || 0);
    const giaVon = (Number(r[3].results[0].v) || 0) + (Number(r[4].results[0].v) || 0) + (Number(r[2].results[0].tra) || 0);
    return { doanhThu, loiNhuan: doanhThu - giaVon, soPhieuXuat: Number(r[0].results[0].n) || 0 };
  };
  const tinhPhanTram = (hienTai, truoc) => truoc === 0 ? (hienTai > 0 ? 100 : 0) : Math.round(((hienTai - truoc) / Math.abs(truoc)) * 100);
  const [a, b] = await Promise.all([tinhThang(thangNay), tinhThang(thangTruoc)]);
  return {
    thangNay: { nhan: thangNay, ...a }, thangTruoc: { nhan: thangTruoc, ...b },
    phanTramDoanhThu: tinhPhanTram(a.doanhThu, b.doanhThu), phanTramLoiNhuan: tinhPhanTram(a.loiNhuan, b.loiNhuan)
  };
}

// ================== HẠN THANH TOÁN ==================
// Hạn của phiếu = hạn ghi riêng trên phiếu, nếu trống = ngày phiếu + số ngày nợ của đối tác, đối tác chưa khai thì theo mức chung ở Cài đặt.
const KHOA_NGAY_NO = { KH: 'SoNgayNoKH', NCC: 'SoNgayNoNCC' };
const soNgayNoChung = (cfg, loaiDT) => { const v = cfg[KHOA_NGAY_NO[loaiDT]]; return v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? SO_NGAY_NO_MAC_DINH : Number(v); };
const congNgay = (iso, n) => { const t = Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z'); return Number.isNaN(t) ? '' : new Date(t + n * 86400e3).toISOString().slice(0, 10); };
const soNgayGiua = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400e3);
function tinhHan(cfg, loaiDT, ngay, hanRieng, dt) {
  const rieng = dt && dt.SoNgayNo !== '' && dt.SoNgayNo !== null && dt.SoNgayNo !== undefined;
  const han = hanRieng || congNgay(ngay, rieng ? Number(dt.SoNgayNo) : soNgayNoChung(cfg, loaiDT));
  return { han, soNgayQua: han ? Math.max(0, soNgayGiua(han, homNayVN())) : 0 };
}
async function getCauHinhCongNo(env) { const c = await docConfig(env); return { SoNgayNoKH: soNgayNoChung(c, 'KH'), SoNgayNoNCC: soNgayNoChung(c, 'NCC') }; }
async function capNhatCauHinhCongNo(env, data) {
  const lenh = Object.values(KHOA_NGAY_NO).filter(k => data && data[k] !== undefined).map(k => {
    const n = Number(data[k]); if (data[k] === '' || !Number.isInteger(n) || n < 0 || n > 999) throw loi('SO_KHONG_HOP_LE: số ngày nợ từ 0 đến 999');
    return lenhGhiConfig(env, k, String(n));
  });
  if (lenh.length) await env.DB.batch(lenh);
  return getCauHinhCongNo(env);
}
async function capNhatHanThanhToan(env, bang, idPhieu, han) {
  if (!['XuatBan', 'NhapKho'].includes(bang)) throw loi('BANG_KHONG_HOP_LE');
  const p = await first(env, `SELECT "Ngay" FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  await run(env, `UPDATE "${bang}" SET "HanThanhToan" = ?2 WHERE "IDPhieu" = ?1`, idPhieu, kiemHan(han, p.Ngay));
  return { updated: true, phieu: chuanHoaDong(await first(env, `SELECT * FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu)) };
}

// ================== CÔNG NỢ ==================
async function getCongNo(env) {
  const db = env.DB;
  // tongTien đã trừ hàng trả lại (traLai) nên tongTien - daNhan/daTra = conNo.
  const [thu, tra] = await db.batch([
    db.prepare(`SELECT "IDPhieu" idPhieu, "SoCT" soCT, 'Bán hàng' loai, "Ngay" ngay, "HanThanhToan" hanRieng, COALESCE(NULLIF("TenKH",''),'Khách lẻ') doiTac, "MaKH" maDoiTac, COALESCE("TongTien",0) - COALESCE("TienTraLai",0) tongTien, COALESCE("TienTraLai",0) traLai, COALESCE("DaThu",0) daNhan
                  FROM "XuatBan" WHERE ${NO_BAN} <> 0
                UNION ALL SELECT "IDPhieu", "SoCT", 'Sửa chữa', "Ngay", NULL, COALESCE(NULLIF("TenKH",''),'Khách lẻ'), "MaKH", COALESCE("TongTien",0), 0, COALESCE("DaThu",0)
                  FROM "SuaChua" WHERE COALESCE("TongTien",0) - COALESCE("DaThu",0) > 0 AND ${SC_CON}
                UNION ALL SELECT "IDPhieu", "SoCT", 'Gia công', "Ngay", NULL, COALESCE("TenDoiTac",''), "MaDoiTac", COALESCE("ChiPhiGiaCong",0), 0, COALESCE("DaThu",0)
                  FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach' AND COALESCE("ChiPhiGiaCong",0) - COALESCE("DaThu",0) > 0`),
    db.prepare(`SELECT "IDPhieu" idPhieu, "SoCT" soCT, 'Nhập kho' loai, "Ngay" ngay, "HanThanhToan" hanRieng, COALESCE("TenNCC",'') doiTac, "MaNCC" maDoiTac, COALESCE("TongTien",0) - COALESCE("TienTraLai",0) tongTien, COALESCE("TienTraLai",0) traLai, COALESCE("DaTra",0) daTra
                  FROM "NhapKho" WHERE ${NO_MUA} <> 0
                UNION ALL SELECT "IDPhieu", "SoCT", 'Thuê gia công', "Ngay", NULL, COALESCE("TenDoiTac",''), "MaDoiTac", COALESCE("ChiPhiGiaCong",0), 0, COALESCE("DaTra",0)
                  FROM "GiaCong" WHERE "Loai" = 'ThueNgoaiGiaCong' AND COALESCE("ChiPhiGiaCong",0) - COALESCE("DaTra",0) > 0`)
  ]);
  const [cfg, timKH, timNCC, ung] = await Promise.all([docConfig(env), napBoTimDoiTac(env, 'KH'), napBoTimDoiTac(env, 'NCC'), docUngTruoc(env)]);
  const dien = (ds, loaiDT, tim, cot) => ds.map(x => {
    const dt = tim(x.maDoiTac, x.doiTac);
    return { ...chuanHoaDong(x), conNo: x.tongTien - x[cot], khoa: dt.khoa, ...tinhHan(cfg, loaiDT, x.ngay, x.hanRieng, dt.dt) };
  });
  const dsThu = dien(thu.results, 'KH', timKH, 'daNhan'), dsTra = dien(tra.results, 'NCC', timNCC, 'daTra');
  // Phiếu đang thu/trả dư (thường do trả hàng): mình phải hoàn cho khách / nhà cung cấp phải hoàn cho mình.
  const canHoan = ds => ds.filter(x => x.conNo <= -0.5).map(x => ({ ...x, canHoan: -x.conNo }));
  const dsUng = (loaiDT, tim) => [...ung[loaiDT]].filter(([, v]) => Math.abs(v) >= 0.5).map(([ma, v]) => ({ ma, ten: tim(ma, '').ten, conLai: Math.round(v) })).sort((a, b) => b.conLai - a.conLai);
  return { phaiThu: dsThu.filter(x => x.conNo > 0), phaiTra: dsTra.filter(x => x.conNo > 0), hoanKhach: canHoan(dsThu), nccHoan: canHoan(dsTra), ungTruocKH: dsUng('KH', timKH), ungTruocNCC: dsUng('NCC', timNCC) };
}
// Tiền ứng trước còn lại theo mã đối tác: { KH: Map(ma -> số), NCC: Map }
async function docUngTruoc(env) {
  const [quy, ct] = await env.DB.batch([
    env.DB.prepare(`SELECT "NguonGoc" g, SUM(CASE WHEN "Loai" = 'Thu' THEN "SoTien" ELSE -"SoTien" END) v FROM "SoQuy" WHERE "NguonGoc" >= 'UngTruoc:' AND "NguonGoc" < 'UngTruoc;' GROUP BY "NguonGoc"`),
    env.DB.prepare(`SELECT "LoaiDT" l, "MaDoiTac" ma, SUM("SoTien") v FROM "CanTru" GROUP BY "LoaiDT","MaDoiTac"`)
  ]);
  const o = { KH: new Map(), NCC: new Map() };
  quy.results.forEach(x => { const [, l, ...ma] = x.g.split(':'); if (o[l]) o[l].set(ma.join(':'), (l === 'KH' ? 1 : -1) * (Number(x.v) || 0)); });
  ct.results.forEach(x => { if (o[x.l]) o[x.l].set(x.ma, (o[x.l].get(x.ma) || 0) - (Number(x.v) || 0)); });
  return o;
}

// Quy phiếu về đúng 1 đối tác: theo MÃ; phiếu cũ không có mã thì nhận theo tên nếu danh mục chỉ có đúng 1 tên đó.
function boTimDoiTac(ds, idField, tenField) {
  const theoMa = new Map(), theoTen = new Map();
  ds.forEach(d => {
    theoMa.set(d[idField], d);
    const t = chuanHoaTen(d[tenField]);
    theoTen.set(t, theoTen.has(t) ? null : d); // null = trùng tên, không đoán
  });
  return (ma, ten) => {
    let d = ma ? theoMa.get(ma) : null;
    const t = chuanHoaTen(ten);
    if (!d && !ma) d = theoTen.get(t) || null;
    if (d) return { khoa: d[idField], ma: d[idField], ten: d[tenField] || ten || '', dt: d };
    if (ma) return { khoa: ma, ma, ten: ten || ma, dt: null };
    if (!t || t === chuanHoaTen('Khách lẻ')) return { khoa: '', ma: '', ten: 'Khách lẻ', dt: null };
    return { khoa: '~' + t, ma: '', ten, dt: null };
  };
}
const BANG_DOI_TAC = { KH: ['KhachHang', 'MaKH', 'TenKH'], NCC: ['NhaCungCap', 'MaNCC', 'TenNCC'] };
async function napBoTimDoiTac(env, loaiDT) {
  const [bang, idField, tenField] = BANG_DOI_TAC[loaiDT];
  return boTimDoiTac(await all(env, `SELECT * FROM "${bang}"`), idField, tenField);
}

async function getCongNoTheoDoiTac(env) {
  const { phaiThu, phaiTra } = await getCongNo(env);
  const [timKH, timNCC] = await Promise.all([napBoTimDoiTac(env, 'KH'), napBoTimDoiTac(env, 'NCC')]);
  const gomNhom = (list, tim) => {
    const map = new Map();
    list.forEach(item => {
      const dt = tim(item.maDoiTac, item.doiTac);
      if (!map.has(dt.khoa)) map.set(dt.khoa, { ten: dt.ten || 'Không rõ', ma: dt.ma, tongNo: 0, soLanNo: 0 });
      const n = map.get(dt.khoa); n.tongNo += item.conNo; n.soLanNo += 1;
    });
    return [...map.values()].sort((a, b) => b.tongNo - a.tongNo);
  };
  return { phaiThuTheoKH: gomNhom(phaiThu, timKH), phaiTraTheoNCC: gomNhom(phaiTra, timNCC) };
}

// ================== ĐỐI CHIẾU CÔNG NỢ (in gửi khách / nhà cung cấp) ==================
const PHIEU_CONG_NO = {
  KH: [
    { bang: 'XuatBan', nhan: 'Bán hàng', sql: `SELECT "IDPhieu" id, "SoCT" soCT, "Ngay" ngay, "Timestamp" ts, "MaKH" ma, "TenKH" ten, "TongTien" tong, "TienTraLai" tra, "DaThu" da, "SoHDDT" soHD FROM "XuatBan"` },
    { bang: 'SuaChua', nhan: 'Sửa chữa', sql: `SELECT "IDPhieu" id, "SoCT" soCT, "Ngay" ngay, "Timestamp" ts, "MaKH" ma, "TenKH" ten, CASE WHEN "TrangThai" = 'Huy' THEN 0 ELSE "TongTien" END tong, "DaThu" da, "SoHDDT" soHD, "TrangThai" trangThai FROM "SuaChua"` },
    { bang: 'GiaCong', nhan: 'Gia công', sql: `SELECT "IDPhieu" id, "SoCT" soCT, "Ngay" ngay, "Timestamp" ts, "MaDoiTac" ma, "TenDoiTac" ten, "ChiPhiGiaCong" tong, "DaThu" da, "SoHDDT" soHD FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach'` }
  ],
  NCC: [
    { bang: 'NhapKho', nhan: 'Mua hàng', sql: `SELECT "IDPhieu" id, "SoCT" soCT, "Ngay" ngay, "Timestamp" ts, "MaNCC" ma, "TenNCC" ten, "TongTien" tong, "TienTraLai" tra, "DaTra" da, "SoHDMuaVao" soHD FROM "NhapKho"` },
    { bang: 'GiaCong', nhan: 'Thuê gia công', sql: `SELECT "IDPhieu" id, "SoCT" soCT, "Ngay" ngay, "Timestamp" ts, "MaDoiTac" ma, "TenDoiTac" ten, "ChiPhiGiaCong" tong, "DaTra" da, "SoHDDT" soHD FROM "GiaCong" WHERE "Loai" = 'ThueNgoaiGiaCong'` }
  ]
};
async function napPhieuCongNo(env, loaiDT) {
  if (!PHIEU_CONG_NO[loaiDT]) throw loi('LOAI_KHONG_HOP_LE');
  const tim = await napBoTimDoiTac(env, loaiDT);
  const ds = [];
  for (const nguon of PHIEU_CONG_NO[loaiDT]) {
    (await all(env, nguon.sql)).forEach(p => ds.push({ ...p, bang: nguon.bang, nhan: nguon.nhan, doiTac: tim(p.ma, p.ten) }));
  }
  return ds;
}

async function getDoiTuongCongNo(env, loaiDT) {
  const map = new Map();
  const [phieu, ung, tim] = await Promise.all([napPhieuCongNo(env, loaiDT), docUngTruoc(env), napBoTimDoiTac(env, loaiDT)]);
  const lay = dt => { if (!map.has(dt.khoa)) map.set(dt.khoa, { khoa: dt.khoa, ma: dt.ma, ten: dt.ten, mst: (dt.dt && dt.dt.MST) || '', conNo: 0, soPhieu: 0, ungTruoc: 0 }); return map.get(dt.khoa); };
  phieu.forEach(p => {
    if (!p.doiTac.khoa) return; // khách lẻ không lập đối chiếu
    const n = lay(p.doiTac); n.conNo += (Number(p.tong) || 0) - (Number(p.tra) || 0) - (Number(p.da) || 0); n.soPhieu++;
  });
  ung[loaiDT].forEach((v, ma) => { if (Math.abs(v) < 0.5 && !map.has(ma)) return; const n = lay(tim(ma, '')); n.conNo -= v; n.ungTruoc = Math.round(v); });
  return [...map.values()].map(n => ({ ...n, conNo: Math.round(n.conNo) })).sort((a, b) => b.conNo - a.conNo || a.ten.localeCompare(b.ten, 'vi'));
}

async function getDoiChieuCongNo(env, loaiDT, khoa, tuNgay, denNgay) {
  tuNgay = tuNgay || ''; denNgay = denNgay || '9999-12-31';
  if (tuNgay > denNgay) throw loi('KHOANG_NGAY_KHONG_HOP_LE');
  const phieu = (await napPhieuCongNo(env, loaiDT)).filter(p => khoa && p.doiTac.khoa === khoa);
  const laThu = loaiDT === 'KH', loaiTT = laThu ? 'Thu' : 'Chi';
  const gocUng = `UngTruoc:${loaiDT}:${khoa}`;
  // Chiều ngược lại (SoTien tính âm) trên phiếu bán / phiếu nhập là tiền hoàn hàng trả, trên khoản ứng trước là trả lại tiền ứng.
  const quy = (await all(env, `SELECT "IDPhieu","SoCT","MaNhom","Ngay","Timestamp","Loai","SoTien","PhuongThuc","NguonGoc" FROM "SoQuy" WHERE "NguonGoc" IN (SELECT value FROM json_each(?1)) ORDER BY "Ngay","Timestamp"`,
    JSON.stringify([gocUng, ...phieu.map(p => `${p.bang}:${p.id}`)]))).filter(q => q.Loai === loaiTT || /^(XuatBan|NhapKho|UngTruoc):/.test(q.NguonGoc));
  if (!phieu.length && !quy.length) throw loi('KHONG_TIM_THAY');
  const j = JSON.stringify(phieu.map(p => p.id));
  const phieuTra = {}, canTru = {};
  (await all(env, `SELECT "IDPhieu","SoCT","IDPhieuGoc","Ngay","Timestamp","SoHD","TongTien" FROM "TraHang" WHERE "Loai" = ?1 AND "IDPhieuGoc" IN (SELECT value FROM json_each(?2))`,
    laThu ? 'TraBan' : 'TraMua', j)).forEach(t => { (phieuTra[t.IDPhieuGoc] = phieuTra[t.IDPhieuGoc] || []).push(t); });
  // Trừ ứng trước vào phiếu không làm đổi tổng nợ của đối tác (tiền ứng đã tính giảm nợ từ ngày nhận) nên không thành dòng riêng.
  (await all(env, `SELECT "IDPhieu", SUM("SoTien") v FROM "CanTru" WHERE "IDPhieu" IN (SELECT value FROM json_each(?1)) GROUP BY "IDPhieu"`, j)).forEach(c => { canTru[c.IDPhieu] = Number(c.v) || 0; });
  const theoPhieu = {}, soCua = {}, thuTu = {};
  phieu.forEach((p, i) => { soCua[`${p.bang}:${p.id}`] = p.soCT || p.id; thuTu[`${p.bang}:${p.id}`] = i; });
  quy.forEach(q => { (theoPhieu[q.NguonGoc] = theoPhieu[q.NguonGoc] || []).push(q); });
  const PT = { TienMat: 'tiền mặt', ChuyenKhoan: 'chuyển khoản', The: 'thẻ' };
  const dong = [];
  phieu.forEach(p => {
    const huy = p.trangThai === 'Huy' ? ' (phiếu đã huỷ)' : '', so = soCua[`${p.bang}:${p.id}`];
    dong.push({ ngay: p.ngay, ts: p.ts, k: 0, soCT: so, dienGiai: `${p.nhan}${p.soHD ? ', hoá đơn số ' + p.soHD : ''}${huy}`, phatSinh: Math.round(Number(p.tong) || 0), thanhToan: 0 });
    (p.bang === 'XuatBan' || p.bang === 'NhapKho' ? phieuTra[p.id] || [] : []).forEach(t => dong.push({ ngay: t.Ngay, ts: t.Timestamp, k: 1, soCT: t.SoCT || t.IDPhieu,
      dienGiai: `Trả lại hàng của phiếu ${so}${t.SoHD ? ', hoá đơn số ' + t.SoHD : ''}`, phatSinh: -Math.round(Number(t.TongTien) || 0), thanhToan: 0 }));
    const ds = theoPhieu[`${p.bang}:${p.id}`] || [];
    const daGhi = ds.reduce((s, q) => s + Math.round(Number(q.SoTien) || 0) * (q.Loai === loaiTT ? 1 : -1), 0);
    // "Đã thu/đã trả" trên phiếu là số gốc; phần không có dòng Sổ quỹ hay cấn trừ (dữ liệu chuyển từ bản cũ) tính theo ngày phiếu.
    const chenh = Math.round((Number(p.da) || 0) - (canTru[p.id] || 0)) - daGhi;
    if (chenh > 0) dong.push({ ngay: p.ngay, ts: p.ts, k: 1, soCT: so, dienGiai: `Đã thanh toán phiếu ${so} (không có phiếu thu/chi)`, phatSinh: 0, thanhToan: chenh });
    else if (chenh < 0) { const c = ds[ds.length - 1] || { Ngay: p.ngay, Timestamp: p.ts }; dong.push({ ngay: c.Ngay, ts: c.Timestamp, k: 2, soCT: so, dienGiai: `Điều chỉnh chênh lệch sổ quỹ phiếu ${so}`, phatSinh: 0, thanhToan: chenh }); }
  });
  // Tiền: 1 phiếu thu/chi trả cho nhiều phiếu hàng gộp thành 1 dòng.
  const nhom = new Map();
  quy.forEach(q => { const k = q.MaNhom || q.IDPhieu; if (!nhom.has(k)) nhom.set(k, []); nhom.get(k).push(q); });
  nhom.forEach(ds => {
    const q = ds[0], pt = PT[q.PhuongThuc] || '', hoan = q.Loai !== loaiTT, ung = ds.filter(x => x.NguonGoc === gocUng), hang = ds.filter(x => x.NguonGoc !== gocUng).sort((a, b) => thuTu[a.NguonGoc] - thuTu[b.NguonGoc]);
    const cho = hang.length > 3 ? `${hang.length} phiếu` : `phiếu ${hang.map(x => soCua[x.NguonGoc]).join(', ')}`;
    const dienGiai = !hang.length ? `${hoan ? 'Trả lại tiền ứng trước' : 'Ứng trước'} ${pt}`.trim()
      : `${hoan ? 'Hoàn tiền' : 'Thanh toán'} ${pt} ${hoan ? 'của' : 'cho'} ${cho}${ung.length ? ', phần còn lại là ứng trước' : ''}`;
    dong.push({ ngay: q.Ngay, ts: q.Timestamp, k: 1, soCT: q.SoCT || q.IDPhieu, dienGiai, phatSinh: 0, thanhToan: ds.reduce((s, x) => s + Math.round(Number(x.SoTien) || 0), 0) * (hoan ? -1 : 1) });
  });
  dong.sort((a, b) => String(a.ngay).localeCompare(String(b.ngay)) || a.k - b.k || String(a.ts).localeCompare(String(b.ts)));
  let soDu = 0, soDuDauKy = 0, tongPhatSinh = 0, tongThanhToan = 0;
  const trongKy = [];
  dong.forEach(d => {
    const ngay = String(d.ngay || '');
    if (ngay > denNgay) return;
    soDu += d.phatSinh - d.thanhToan;
    if (ngay < tuNgay) { soDuDauKy = soDu; return; }
    tongPhatSinh += d.phatSinh; tongThanhToan += d.thanhToan;
    trongKy.push({ ngay, soCT: d.soCT, dienGiai: d.dienGiai, phatSinh: d.phatSinh, thanhToan: d.thanhToan, soDu });
  });
  const dt = phieu.length ? phieu[0].doiTac : (await napBoTimDoiTac(env, loaiDT))(khoa, ''), m = dt.dt || {};
  return {
    loai: loaiDT, doiTac: { ma: dt.ma, ten: dt.ten, mst: m.MST || '', diaChi: m.DiaChi || '', sdt: m.SDT || '' },
    soDuDauKy, dong: trongKy, tongPhatSinh, tongThanhToan, soDuCuoiKy: soDu
  };
}

// ================== TUỔI NỢ, HẠN MỨC ==================
const loaiDTHopLe = l => { if (l !== 'KH' && l !== 'NCC') throw loi('LOAI_KHONG_HOP_LE'); return l; };
// Nợ hiện tại của từng đối tác chia theo số ngày quá hạn (tính đến hôm nay). Mọi nhóm cộng lại = tổng còn nợ trên tab Công nợ.
async function getTuoiNo(env, loaiDT) {
  loaiDTHopLe(loaiDT);
  const cn = await getCongNo(env), map = new Map();
  const lay = (khoa, ten) => { if (!map.has(khoa)) map.set(khoa, { khoa, ten, chuaHan: 0, q30: 0, q60: 0, q61: 0, tong: 0, ungTruoc: 0, soPhieu: 0, quaLauNhat: 0, phieu: [] }); return map.get(khoa); };
  (loaiDT === 'KH' ? cn.phaiThu : cn.phaiTra).forEach(x => {
    const n = lay(x.khoa, x.doiTac), q = x.soNgayQua, o = q <= 0 ? 'chuaHan' : q <= 30 ? 'q30' : q <= 60 ? 'q60' : 'q61';
    n[o] += x.conNo; n.tong += x.conNo; n.soPhieu++; n.quaLauNhat = Math.max(n.quaLauNhat, q);
    n.phieu.push({ idPhieu: x.idPhieu, soCT: x.soCT || x.idPhieu, loai: x.loai, ngay: x.ngay, han: x.han, soNgayQua: q, conNo: Math.round(x.conNo) });
  });
  (loaiDT === 'KH' ? cn.ungTruocKH : cn.ungTruocNCC).forEach(u => { lay(u.ma, u.ten).ungTruoc = u.conLai; });
  const ds = [...map.values()].map(n => { ['chuaHan', 'q30', 'q60', 'q61', 'tong'].forEach(k => { n[k] = Math.round(n[k]); }); n.phieu.sort((a, b) => String(a.han).localeCompare(String(b.han))); return n; })
    .sort((a, b) => (b.q30 + b.q60 + b.q61) - (a.q30 + a.q60 + a.q61) || b.tong - a.tong);
  return { loai: loaiDT, ngay: homNayVN(), ds };
}
// Mọi thứ cần khi thu tiền / bán hàng cho 1 đối tác: phiếu còn nợ (hạn sớm trước), ứng trước, hạn mức, nợ quá hạn.
async function getThongTinNo(env, loaiDT, khoa) {
  loaiDTHopLe(loaiDT);
  if (!khoa) throw loi('KHONG_TIM_THAY');
  const [bang, idField, tenField] = BANG_DOI_TAC[loaiDT];
  const [cn, ung, m] = await Promise.all([getCongNo(env), docUngTruoc(env), first(env, `SELECT * FROM "${bang}" WHERE "${idField}" = ?1`, khoa)]);
  const phieu = (loaiDT === 'KH' ? cn.phaiThu : cn.phaiTra).filter(x => x.khoa === khoa), du = (loaiDT === 'KH' ? cn.hoanKhach : cn.nccHoan).filter(x => x.khoa === khoa);
  if (!m && !phieu.length) throw loi('KHONG_TIM_THAY');
  const ungTruoc = Math.round(ung[loaiDT].get(khoa) || 0), BANG_LOAI = { 'Bán hàng': 'XuatBan', 'Sửa chữa': 'SuaChua', 'Gia công': 'GiaCong', 'Nhập kho': 'NhapKho', 'Thuê gia công': 'GiaCong' };
  const quaHan = phieu.filter(x => x.soNgayQua > 0);
  return {
    khoa, ma: m ? khoa : '', ten: m ? m[tenField] : phieu[0].doiTac, ungTruoc,
    dangNo: Math.round(tong(phieu, x => x.conNo) - tong(du, x => x.canHoan)) - ungTruoc,
    quaHan: Math.round(tong(quaHan, x => x.conNo)), soPhieuQuaHan: quaHan.length,
    hanMuc: m && m.HanMucNo !== null && m.HanMucNo !== undefined ? Number(m.HanMucNo) : null,
    phieu: phieu.map(x => ({ bang: BANG_LOAI[x.loai], idPhieu: x.idPhieu, soCT: x.soCT || x.idPhieu, loai: x.loai, ngay: x.ngay, han: x.han, soNgayQua: x.soNgayQua, conNo: Math.round(x.conNo) })).filter(x => x.conNo > 0)
      .sort((a, b) => String(a.han).localeCompare(String(b.han)) || String(a.ngay).localeCompare(String(b.ngay)))
  };
}

// ================== NHẬP – XUẤT – TỒN THEO KỲ + THẺ KHO ==================
const lamTienVN = n => Math.round(Number(n) || 0) || 0;
const NHAN_BIEN_DONG = { 1: 'Nhập mua', 2: 'Xuất bán', 3: 'Linh kiện sửa chữa', 4: 'Xuất gia công', 5: 'Điều chỉnh', 6: 'Khách trả hàng', 7: 'Trả nhà cung cấp' };
// Đi qua sổ kho của 1 mặt hàng: phần trước kỳ (và phiếu "Tồn đầu kỳ" lập đúng ngày đầu kỳ) là tồn đầu, phần trong kỳ
// là nhập / xuất. Giá trị = chênh lệch giá trị tồn do từng dòng gây ra nên Đầu + Nhập - Xuất = Cuối.
function tinhKyKho(suKien, tuNgay, denNgay, phieuTonDau) {
  const s = { ton: 0, gia: 0 };
  const r = { tonDau: 0, gtDau: 0, nhap: 0, gtNhap: 0, xuat: 0, dong: [] };
  let gtTruocKy = 0, gtPhieuTonDau = 0;
  for (const e of suKien) {
    const ngay = String(e.Ngay || '');
    if (ngay > denNgay) break;
    const q = Number(e.Q) || 0;
    apDungSuKienKho(s, e);
    const coGia = (e.K === 5 || e.K === 6) && e.TT !== null && e.TT !== '';
    if (ngay < tuNgay) { r.tonDau += q; gtTruocKy = lamTron4(s.ton) * Math.round(s.gia); continue; }
    if (ngay === tuNgay && e.K === 5 && phieuTonDau.has(e.Phieu)) { r.tonDau += q; gtPhieuTonDau += q * (coGia ? Number(e.TT) || 0 : Math.round(s.gia)); continue; }
    if (q > 0) { r.nhap += q; r.gtNhap += e.K === 1 ? Number(e.TT) || 0 : q * (coGia ? Number(e.TT) || 0 : Math.round(s.gia)); }
    else r.xuat -= q;
    r.dong.push({ e, q });
  }
  r.gtDau = gtTruocKy + gtPhieuTonDau;
  r.tonDau = lamTron4(r.tonDau); r.nhap = lamTron4(r.nhap); r.xuat = lamTron4(r.xuat);
  r.tonCuoi = lamTron4(r.tonDau + r.nhap - r.xuat);
  r.gtDau = lamTienVN(r.gtDau); r.gtNhap = lamTienVN(r.gtNhap);
  r.gtCuoi = lamTienVN(r.tonCuoi * Math.round(s.gia));
  r.gtXuat = r.gtDau + r.gtNhap - r.gtCuoi;
  return r;
}
async function docPhieuTonDau(env) {
  return new Set((await allRaw(env, `SELECT "IDPhieu" FROM "KiemKe" WHERE "Loai" = 'TonDauKy'`)).map(x => x.IDPhieu));
}

async function getNhapXuatTon(env, tuNgay, denNgay) {
  tuNgay = tuNgay || ''; denNgay = denNgay || '9999-12-31';
  if (tuNgay > denNgay) throw loi('KHOANG_NGAY_KHONG_HOP_LE');
  const hhs = await all(env, `SELECT "MaHH","TenHH","DVT" FROM "HangHoa" WHERE "Loai" = 'HangHoa'`);
  const theoMa = {};
  (await docSuKienKho(env, hhs.map(h => h.MaHH))).forEach(e => { (theoMa[e.MaHH] = theoMa[e.MaHH] || []).push(e); });
  const phieuTonDau = await docPhieuTonDau(env);
  return hhs.map(h => {
    const r = tinhKyKho(theoMa[h.MaHH] || [], tuNgay, denNgay, phieuTonDau);
    delete r.dong;
    return { MaHH: h.MaHH, TenHH: h.TenHH, DVT: h.DVT, ...r };
  }).filter(x => x.tonDau || x.nhap || x.xuat || x.tonCuoi || x.gtCuoi)
    .sort((a, b) => String(a.TenHH).localeCompare(String(b.TenHH), 'vi'));
}

async function getTheKho(env, maHH, tuNgay, denNgay) {
  tuNgay = tuNgay || ''; denNgay = denNgay || '9999-12-31';
  if (tuNgay > denNgay) throw loi('KHOANG_NGAY_KHONG_HOP_LE');
  const h = await first(env, `SELECT "MaHH","TenHH","DVT" FROM "HangHoa" WHERE "MaHH" = ?1 AND "Loai" = 'HangHoa'`, maHH);
  if (!h) throw loi('KHONG_TIM_THAY_HANG_HOA');
  const r = tinhKyKho(await docSuKienKho(env, [maHH]), tuNgay, denNgay, await docPhieuTonDau(env));
  let ton = r.tonDau;
  const dong = r.dong.map(({ e, q }) => {
    ton = lamTron4(ton + q);
    const dienGiai = NHAN_BIEN_DONG[e.K] + (e.DoiTac ? (e.K === 5 ? ': ' : ' — ') + e.DoiTac : '');
    return { ngay: e.Ngay, soCT: e.SoCT || e.Phieu || '', dienGiai, nhap: q > 0 ? lamTron4(q) : 0, xuat: q < 0 ? lamTron4(-q) : 0, ton };
  });
  return { MaHH: h.MaHH, TenHH: h.TenHH, DVT: h.DVT || '', tonDau: r.tonDau, nhap: r.nhap, xuat: r.xuat, tonCuoi: r.tonCuoi, dong };
}

// ================== THÔNG TIN CÔNG TY (in trên chứng từ) ==================
// Lưu trong bảng Config (khoá tiền tố CongTy_). Chưa khai thì dùng mặc định theo đăng ký kinh doanh đang dùng trên
// các bộ chứng từ hiện có — Admin sửa ở tab Cài đặt.
const THONG_TIN_CONG_TY_MAC_DINH = {
  Ten: 'CÔNG TY TNHH DỊCH VỤ CÔNG NGHỆ PHƯƠNG LINH',
  DiaChi: 'Số 6, Đường 5, phường Hiệp Bình, TP. Hồ Chí Minh',
  MST: MST_CONG_TY, SDT: '', Email: '', Website: '',
  DaiDien: '', ChucVu: 'Giám đốc', NoiLap: 'TP. Hồ Chí Minh',
  DieuKhoanBaoGia: '- Hàng mới 100%, bảo hành theo tiêu chuẩn của nhà sản xuất.\n- Đơn giá đã bao gồm chi phí giao hàng trong nội thành TP. Hồ Chí Minh.\n- Thanh toán bằng chuyển khoản sau khi giao hàng và nhận hoá đơn GTGT.',
  HieuLucBaoGiaNgay: '30'
};
const KHOA_CONG_TY = Object.keys(THONG_TIN_CONG_TY_MAC_DINH);
async function getThongTinCongTy(env) {
  const c = await docConfig(env);
  const o = {};
  KHOA_CONG_TY.forEach(k => { const v = c['CongTy_' + k]; o[k] = (v === undefined || v === null || v === '') ? THONG_TIN_CONG_TY_MAC_DINH[k] : v; });
  o.NganHang = { bankBin: c.BankBin || '', bankAccountNumber: c.BankAccountNumber || '', bankAccountName: c.BankAccountName || '', tenNganHang: c.CongTy_TenNganHang || '' };
  return o;
}
async function capNhatThongTinCongTy(env, data) {
  data = data || {};
  const lenh = [];
  KHOA_CONG_TY.forEach(k => { if (data[k] != null) lenh.push(lenhGhiConfig(env, 'CongTy_' + k, String(data[k]).trim())); });
  if (data.TenNganHang != null) lenh.push(lenhGhiConfig(env, 'CongTy_TenNganHang', String(data.TenNganHang).trim()));
  if (data.Ten != null) lenh.push(lenhGhiConfig(env, 'CompanyName', String(data.Ten).trim())); // tên hiện trên thanh đầu trang
  if (lenh.length) await env.DB.batch(lenh);
  return getThongTinCongTy(env);
}

// ================== BÁO GIÁ ==================
// Không đụng tồn kho. Dòng báo giá dùng lại lapDongCT (cùng cách tính thuế/thành tiền với phiếu xuất) để khi chốt sang
// phiếu xuất số tiền khớp tuyệt đối với báo giá đã gửi khách.
const TRANG_THAI_BAO_GIA = ['Nhap', 'DaGui', 'DaChot', 'Huy'];
const GIOI_HAN_DONG_BAO_GIA = 80;
async function getBaoGiaList(env, gioiHan) {
  const n = Number(gioiHan) || 0;
  if (!n) return all(env, `SELECT * FROM "BaoGia" ORDER BY "Timestamp" DESC, rowid DESC`);
  return all(env, `SELECT * FROM "BaoGia" WHERE "IDPhieu" IN (SELECT "IDPhieu" FROM "BaoGia" ORDER BY "Timestamp" DESC, rowid DESC LIMIT ?1)
    OR COALESCE("TrangThai",'') IN ('Nhap','DaGui') ORDER BY "Timestamp" DESC, rowid DESC`, n);
}
// Số báo giá dễ đọc theo năm: BG26-0001, BG26-0002... (lấy số lớn nhất đã có + 1, xoá báo giá không làm trùng số).
async function taoSoBaoGia(env, ngay) {
  const nam = String(ngay || homNayVN()).slice(2, 4);
  const tienTo = `BG${nam}-`;
  const r = await first(env, `SELECT MAX(CAST(substr("SoBaoGia", ?2) AS INTEGER)) n FROM "BaoGia" WHERE "SoBaoGia" LIKE ?1`, tienTo + '%', tienTo.length + 1);
  return tienTo + String((Number(r && r.n) || 0) + 1).padStart(4, '0');
}
function dauPhieuBaoGia(data, dong) {
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  return {
    Ngay: data.Ngay || homNayVN(), HieuLucDen: data.HieuLucDen || '', MaKH: data.MaKH || '', TenKH: data.TenKH || '',
    MSTKhachHang: String(data.MSTKhachHang || ''), DiaChiKH: data.DiaChiKH || '', NguoiLienHe: data.NguoiLienHe || '',
    TieuDe: data.TieuDe || '', DieuKhoan: data.DieuKhoan || '', GhiChu: data.GhiChu || '',
    TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTienTruocThue + tongTienThue
  };
}
async function saveBaoGia(env, data, user) {
  data = data || {};
  if (data.Ngay) kiemNgayChungTu(data.Ngay, 'ngày báo giá');
  kiemNgayXa(data.HieuLucDen, 'ngày hiệu lực');
  const items = (data.items || []).filter(it => it && it.MaHH && Number(it.SoLuong) > 0);
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  if (items.length > GIOI_HAN_DONG_BAO_GIA) throw loi(`QUA_NHIEU_DONG: 1 báo giá tối đa ${GIOI_HAN_DONG_BAO_GIA} dòng hàng`);
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  const thieu = items.find(it => !hhMap[it.MaHH]);
  if (thieu) throw loi(`KHONG_TIM_THAY_HANG_HOA: ${thieu.TenHH || thieu.MaHH}`);
  const dong = items.map(it => lapDongCT(it, hhMap[it.MaHH]));
  const dau = dauPhieuBaoGia(data, dong);
  if (data.IDPhieu) {
    const cu = await first(env, `SELECT "TrangThai","SoBaoGia" FROM "BaoGia" WHERE "IDPhieu" = ?1`, data.IDPhieu);
    if (!cu) throw loi('KHONG_TIM_THAY_BAO_GIA');
    if (cu.TrangThai === 'DaChot') throw loi('BAO_GIA_DA_CHOT: báo giá đã chốt thành phiếu xuất — muốn đổi thì tạo bản sao rồi sửa bản sao.');
    const idPhieu = data.IDPhieu;
    const cols = Object.keys(dau);
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM "BaoGiaCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
      env.DB.prepare(`UPDATE "BaoGia" SET ${cols.map((c, i) => `"${c}" = ?${i + 2}`).join(', ')} WHERE "IDPhieu" = ?1`)
        .bind(idPhieu, ...cols.map(c => giaTriCot('BaoGia', c, dau[c]))),
      ...lenhThem(env.DB, 'BaoGiaCT', dong.map(d => ({ ...d, IDPhieu: idPhieu })))
    ]);
    return { updated: true, idPhieu, phieu: chuanHoaDong(await first(env, `SELECT * FROM "BaoGia" WHERE "IDPhieu" = ?1`, idPhieu)) };
  }
  const idPhieu = taoId('BG');
  const phieu = { IDPhieu: idPhieu, SoBaoGia: await taoSoBaoGia(env, dau.Ngay), ...dau, TrangThai: 'Nhap', IDPhieuXuat: '', NguoiTao: user.TenDangNhap, Timestamp: bayGio() };
  await env.DB.batch([
    ...lenhThem(env.DB, 'BaoGia', [phieu]),
    ...lenhThem(env.DB, 'BaoGiaCT', dong.map(d => ({ ...d, IDPhieu: idPhieu })))
  ]);
  return { created: true, idPhieu, phieu: chuanHoaDong(phieu) };
}
async function capNhatTrangThaiBaoGia(env, idPhieu, trangThai) {
  // 'DaChot' chỉ đặt được bằng cách tạo phiếu xuất từ báo giá (để luôn có phiếu xuất đi kèm).
  if (!['Nhap', 'DaGui', 'Huy'].includes(trangThai)) throw loi('TRANG_THAI_KHONG_HOP_LE');
  const cu = await first(env, `SELECT "TrangThai" FROM "BaoGia" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!cu) throw loi('KHONG_TIM_THAY_BAO_GIA');
  if (cu.TrangThai === 'DaChot') throw loi('BAO_GIA_DA_CHOT: báo giá đã chốt thành phiếu xuất — muốn mở lại thì xoá phiếu xuất đó.');
  await run(env, `UPDATE "BaoGia" SET "TrangThai" = ?2 WHERE "IDPhieu" = ?1`, idPhieu, trangThai);
  return { updated: true };
}
async function xoaBaoGia(env, idPhieu) {
  const kq = await env.DB.batch([
    env.DB.prepare(`DELETE FROM "BaoGia" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`DELETE FROM "BaoGiaCT" WHERE "IDPhieu" = ?1`).bind(idPhieu)
  ]);
  if (!kq[0].meta.changes) throw loi('KHONG_TIM_THAY_BAO_GIA');
  return { deleted: true };
}

// ================== KIỂM KÊ KHO / NHẬP TỒN ĐẦU KỲ ==================
// Loai 'KiemKe': nhập SỐ ĐẾM THỰC TẾ, app tự tính chênh lệch so với sổ và ghi 1 dòng DieuChinhKho (+ thừa / − thiếu).
//   Phần thừa ghi theo giá vốn bình quân hiện tại -> không làm đổi giá vốn; phần thiếu chỉ giảm số lượng.
// Loai 'TonDauKy': hàng đã có sẵn trước khi dùng app / mua ngoài không hoá đơn — nhập SỐ LƯỢNG CỘNG THÊM + GIÁ VỐN.
//   (Hàng mua có hoá đơn, cần theo dõi nợ nhà cung cấp thì dùng phiếu Nhập kho, không dùng phiếu này.)
// Toàn bộ kiểm tra làm trong JS trước, ghi DB bằng ĐÚNG 1 batch (đầu phiếu + chi tiết + điều chỉnh + tính lại tồn).
const LOAI_KIEM_KE = ['KiemKe', 'TonDauKy'];
const GIOI_HAN_DONG_KIEM_KE = 150;
const lamTron4 = n => Math.round((Number(n) || 0) * 10000) / 10000;
async function getKiemKeList(env) {
  return all(env, `SELECT * FROM "KiemKe" ORDER BY "Timestamp" DESC, rowid DESC LIMIT 300`);
}
async function getKiemKeDetail(env, idPhieu) {
  return { items: await all(env, `SELECT * FROM "KiemKeCT" WHERE "IDPhieu" = ?1 ORDER BY "ID"`, idPhieu) };
}
async function saveKiemKe(env, data, user) {
  data = data || {};
  const loai = data.Loai;
  if (!LOAI_KIEM_KE.includes(loai)) throw loi('LOAI_KHONG_HOP_LE');
  const items = (data.items || []).filter(it => it && it.MaHH);
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  if (items.length > GIOI_HAN_DONG_KIEM_KE) throw loi(`QUA_NHIEU_DONG: 1 phiếu tối đa ${GIOI_HAN_DONG_KIEM_KE} mặt hàng — chia thành nhiều phiếu`);
  const daCo = new Set();
  for (const it of items) {
    if (daCo.has(it.MaHH)) throw loi(`TRUNG_MAT_HANG: ${it.TenHH || it.MaHH} có 2 dòng trong cùng 1 phiếu`);
    daCo.add(it.MaHH);
    const sl = Number(it.SoLuong);
    if (!Number.isFinite(sl) || sl < 0 || (loai === 'TonDauKy' && sl <= 0)) throw loi(`SO_LUONG_KHONG_HOP_LE: ${it.TenHH || it.MaHH}`);
    if (loai === 'TonDauKy' && !(Number(it.DonGia) >= 0)) throw loi(`DON_GIA_KHONG_HOP_LE: ${it.TenHH || it.MaHH}`);
  }
  const hhMap = await layHangHoaMap(env, items.map(i => i.MaHH));
  for (const it of items) {
    const hh = hhMap[it.MaHH];
    if (!hh) throw loi(`KHONG_TIM_THAY_HANG_HOA: ${it.TenHH || it.MaHH}`);
    if (hh.Loai !== 'HangHoa') throw loi(`KHONG_PHAI_HANG_HOA: "${hh.TenHH}" là dịch vụ, không có tồn kho`);
  }
  const idPhieu = taoId('KK');
  const ngay = data.Ngay || homNayVN();
  kiemNgayChungTu(ngay, 'ngày kiểm kê');
  await chanKhoaSo(env, ngay);
  const ts = bayGio();
  const nhanPhieu = loai === 'KiemKe' ? 'Kiểm kê' : 'Tồn đầu kỳ';
  const ct = [], dc = [];
  let giaTri = 0;
  for (const it of items) {
    const hh = hhMap[it.MaHH];
    const tonSo = lamTron4(hh.TonKho);
    const giaVon = Number(hh.GiaVonTB) || 0;
    let thucTe, chenh, donGia;
    if (loai === 'KiemKe') {
      thucTe = lamTron4(it.SoLuong); chenh = lamTron4(thucTe - tonSo); donGia = giaVon;
    } else {
      chenh = lamTron4(it.SoLuong); thucTe = lamTron4(tonSo + chenh); donGia = Number(it.DonGia) || 0;
    }
    const lyDo = String(it.LyDo || '').trim().slice(0, 200);
    ct.push({ IDPhieu: idPhieu, MaHH: hh.MaHH, TenHH: hh.TenHH, DVT: hh.DVT || '', TonSo: tonSo, ThucTe: thucTe, ChenhLech: chenh, DonGia: donGia, LyDo: lyDo });
    if (Math.abs(chenh) > 1e-9) {
      giaTri += Math.round(chenh * donGia);
      dc.push({
        MaHH: hh.MaHH, Ngay: ngay, SoLuongQuyDoi: chenh,
        // Chỉ dòng TĂNG có giá mới tham gia tính giá vốn bình quân; giá 0 coi như không có giá (không kéo giá vốn về 0).
        DonGiaQuyDoi: chenh > 0 && donGia > 0 ? donGia : null,
        LyDo: `${nhanPhieu} ${idPhieu}${lyDo ? ': ' + lyDo : ''}`.slice(0, 250), NguoiTao: user.TenDangNhap, Timestamp: ts, IDPhieu: idPhieu
      });
    }
  }
  const phieu = { IDPhieu: idPhieu, Ngay: ngay, Loai: loai, GhiChu: String(data.GhiChu || '').slice(0, 300), SoMatHang: ct.length, GiaTriChenhLech: giaTri, NguoiTao: user.TenDangNhap, Timestamp: ts };
  const maHHs = duyNhat(dc.map(d => d.MaHH));
  const lenh = [...lenhThem(env.DB, 'KiemKe', [phieu]), ...lenhDanhSo(env, 'KiemKe', [phieu]), ...lenhThem(env.DB, 'KiemKeCT', ct)];
  if (dc.length) lenh.push(...lenhThem(env.DB, 'DieuChinhKho', dc), lenhTinhLaiTon(env.DB, maHHs));
  await env.DB.batch(lenh);
  const tonKhoCapNhat = maHHs.length ? await sauKhiGhiKho(env, maHHs) : {};
  phieu.SoCT = await docSoCT(env, 'KiemKe', idPhieu);
  return { idPhieu, phieu: chuanHoaDong(phieu), soDongDieuChinh: dc.length, tonKhoCapNhat };
}
async function xoaKiemKe(env, idPhieu) {
  const found = await first(env, `SELECT "IDPhieu","Ngay" FROM "KiemKe" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!found) throw loi('KHONG_TIM_THAY_PHIEU');
  await chanKhoaSo(env, found.Ngay);
  const maHHs = duyNhat((await allRaw(env, `SELECT "MaHH" FROM "DieuChinhKho" WHERE "IDPhieu" = ?1`, idPhieu)).map(r => r.MaHH));
  const lenh = [
    env.DB.prepare(`DELETE FROM "DieuChinhKho" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`DELETE FROM "KiemKeCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`DELETE FROM "KiemKe" WHERE "IDPhieu" = ?1`).bind(idPhieu)
  ];
  if (maHHs.length) lenh.push(lenhTinhLaiTon(env.DB, maHHs));
  await env.DB.batch(lenh);
  const tonKhoCapNhat = maHHs.length ? await sauKhiGhiKho(env, maHHs) : {};
  return { deleted: true, tonKhoCapNhat };
}

// ================== TRẢ HÀNG (khách trả lại / trả lại nhà cung cấp) ==================
// Luôn lập từ phiếu gốc: đơn giá, thuế, đơn vị, giá vốn lấy theo dòng gốc, người dùng chỉ nhập SỐ LƯỢNG trả. Hàng trả:
//   - tồn kho cộng lại (TraBan) hoặc trừ ra (TraMua), tính từ sổ như mọi phiếu khác;
//   - công nợ của phiếu gốc giảm (cột TienTraLai); tiền đã thu/trả dư thì hoàn bằng hoanTienTraHang, có dòng Sổ quỹ;
//   - doanh thu / giá vốn ghi giảm vào NGÀY TRẢ, không sửa ngược kỳ đã bán.
const LOAI_TRA = {
  TraBan: { loai: 'TraBan', bang: 'XuatBan', ct: 'XuatBanCT', ma: 'MaKH', ten: 'TenKH', soHD: 'SoHDDT', no: NO_BAN, cotTien: 'DaThu', loaiQuyHoan: 'Chi', nhomMuc: 'HoanTienKhach' },
  TraMua: { loai: 'TraMua', bang: 'NhapKho', ct: 'NhapKhoCT', ma: 'MaNCC', ten: 'TenNCC', soHD: 'SoHDMuaVao', no: NO_MUA, cotTien: 'DaTra', loaiQuyHoan: 'Thu', nhomMuc: 'NccHoanTien' }
};
function layLoaiTra(loai) { if (!Object.prototype.hasOwnProperty.call(LOAI_TRA, loai)) throw loi('LOAI_KHONG_HOP_LE'); return LOAI_TRA[loai]; }
const lenhTinhTienTraLai = (env, l, idGoc) => env.DB.prepare(`UPDATE "${l.bang}" SET "TienTraLai" = (SELECT COALESCE(SUM("TongTien"),0) FROM "TraHang" WHERE "IDPhieuGoc" = ?1 AND "Loai" = ?2) WHERE "IDPhieu" = ?1`).bind(idGoc, l.loai);

async function getTraHangList(env, gioiHan) {
  const n = Math.min(Math.max(Number(gioiHan) || 1000, 1), 1000);
  return all(env, `SELECT t.*, COALESCE(x."SoHDDT", k."SoHDMuaVao", '') "SoHDGoc", COALESCE(x."Ngay", k."Ngay", '') "NgayGoc", COALESCE(x."TrangThaiHD", '') "TrangThaiHDGoc", COALESCE(x."SoCT", k."SoCT", '') "SoCTGoc"
    FROM "TraHang" t LEFT JOIN "XuatBan" x ON t."Loai" = 'TraBan' AND x."IDPhieu" = t."IDPhieuGoc" LEFT JOIN "NhapKho" k ON t."Loai" = 'TraMua' AND k."IDPhieu" = t."IDPhieuGoc"
    ORDER BY t."Timestamp" DESC, t.rowid DESC LIMIT ?1`, n);
}
// Tìm phiếu gốc theo tên đối tác / số hoá đơn / mã phiếu trên TOÀN BỘ lịch sử (danh sách ở trình duyệt chỉ có 200 phiếu gần nhất).
async function timPhieuDeTra(env, loai, tuKhoa) {
  const l = layLoaiTra(loai);
  const boDau = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const tu = boDau(tuKhoa).trim();
  const ds = await all(env, `SELECT "IDPhieu", "SoCT", "Ngay", "${l.ten}" ten, "${l.soHD}" soHD, "TongTien", "TienTraLai" FROM "${l.bang}"
    WHERE COALESCE("TongTien",0) > COALESCE("TienTraLai",0) ORDER BY "Ngay" DESC, "Timestamp" DESC`);
  return (tu ? ds.filter(p => boDau(`${p.ten} ${p.soHD} ${p.SoCT} ${p.IDPhieu} ${ngayVN(p.Ngay)}`).includes(tu)) : ds).slice(0, 40);
}
async function getPhieuDeTra(env, loai, idPhieu) {
  const l = layLoaiTra(loai);
  const [p, ct, daTra] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM "${l.bang}" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`SELECT c.*, h."Loai" "LoaiHH", h."DVT" "DVTChinh", h."TonKho" "TonKho" FROM "${l.ct}" c LEFT JOIN "HangHoa" h ON h."MaHH" = c."MaHH" WHERE c."IDPhieu" = ?1 ORDER BY c."ID"`).bind(idPhieu),
    env.DB.prepare(`SELECT c."IDCTGoc" id, SUM(c."SoLuong") sl, SUM(c."ThanhTien") tt, SUM(c."TienThue") thue, SUM(c."SoLuongQuyDoi") qd FROM "TraHangCT" c JOIN "TraHang" t ON t."IDPhieu" = c."IDPhieu"
      WHERE t."IDPhieuGoc" = ?1 AND t."Loai" = ?2 GROUP BY c."IDCTGoc"`).bind(idPhieu, loai)
  ]);
  if (!p.results.length) throw loi('KHONG_TIM_THAY_PHIEU');
  const tra = {}; daTra.results.forEach(r => { tra[r.id] = r; });
  const items = ct.results.map(c => {
    const t = tra[c.ID] || {};
    return { ...chuanHoaDong(c), DaTra: lamTron4(t.sl), ConTraDuoc: Math.max(0, lamTron4((Number(c.SoLuong) || 0) - (Number(t.sl) || 0))), _tra: t };
  });
  return { phieu: chuanHoaDong(p.results[0]), items };
}
async function docPhieuGoc(env, l, idPhieu) { return chuanHoaDong(await first(env, `SELECT * FROM "${l.bang}" WHERE "IDPhieu" = ?1`, idPhieu) || {}); }

async function saveTraHang(env, data, user) {
  data = data || {};
  const l = layLoaiTra(data.Loai);
  const goc = await getPhieuDeTra(env, data.Loai, data.IDPhieuGoc);
  const ngay = data.Ngay || homNayVN();
  kiemNgayChungTu(ngay, 'ngày trả hàng');
  if (ngay < String(goc.phieu.Ngay || '').slice(0, 10)) throw loi(`NGAY_KHONG_HOP_LE: ngày trả hàng phải từ ngày của phiếu gốc (${ngayVN(goc.phieu.Ngay)}) trở đi`);
  await chanKhoaSo(env, ngay);
  const chon = (data.items || []).filter(it => it && Number(it.SoLuong) !== 0);
  if (!chon.length) throw loi('KHONG_CO_HANG_HOA');
  const theoID = new Map(goc.items.map(g => [Number(g.ID), g])), daCo = new Set();
  const dong = chon.map(it => {
    const id = Number(it.IDCT), g = theoID.get(id), sl = lamTron4(it.SoLuong);
    if (!g) throw loi('KHONG_TIM_THAY_DONG_HANG: dòng hàng không thuộc phiếu gốc, mở lại phiếu rồi thử lại');
    if (daCo.has(id)) throw loi(`TRUNG_MAT_HANG: ${g.TenHH} có 2 dòng trả cho cùng 1 dòng gốc`);
    daCo.add(id);
    if (!(sl > 0)) throw loi(`SO_LUONG_KHONG_HOP_LE: ${g.TenHH}`);
    if (sl > g.ConTraDuoc + 1e-9) throw loi(`TRA_QUA_SO_LUONG: ${g.TenHH} chỉ còn trả được ${g.ConTraDuoc} ${g.DVT || ''}${g.DaTra ? ` (đã trả ${g.DaTra})` : ''}`);
    const slGoc = Number(g.SoLuong) || 0, t = g._tra, tl = sl / slGoc;
    // Trả nốt phần còn lại thì lấy đúng phần tiền còn lại, để trả nhiều lần cộng lại khớp từng đồng với phiếu gốc.
    const traNot = Math.abs(sl - g.ConTraDuoc) < 1e-9;
    const thanhTien = Math.round((traNot ? (Number(g.ThanhTien) || 0) - (Number(t.tt) || 0) : (Number(g.ThanhTien) || 0) * tl) * 100) / 100;
    const tienThue = traNot ? (Number(g.TienThue) || 0) - (Number(t.thue) || 0) : Math.round((Number(g.TienThue) || 0) * tl);
    const quyDoiGoc = g.SoLuongQuyDoi === '' ? slGoc : Number(g.SoLuongQuyDoi) || 0;
    return {
      MaHH: g.MaHH, TenHH: g.TenHH, SoLuong: sl, DonGia: Number(g.DonGia) || 0, ThanhTien: thanhTien, ThueSuat: String(g.ThueSuat || '0'), TienThue: tienThue,
      ThanhTienSauThue: thanhTien + tienThue, DVT: g.DVT || '', HeSoQuyDoi: Number(g.HeSoQuyDoi) || 1,
      SoLuongQuyDoi: traNot ? lamTron4(quyDoiGoc - (Number(t.qd) || 0)) : lamTron4(quyDoiGoc * tl),
      Loai: l.loai, IDCTGoc: id, GiaVon: l.loai === 'TraBan' ? Number(g.GiaVon) || 0 : 0
    };
  });
  const maHHs = duyNhat(dong.map(d => d.MaHH));
  if (l.loai === 'TraMua') kiemTraTon(dong, await layHangHoaMap(env, maHHs), false); // hàng đã bán hết thì không còn để trả nhà cung cấp
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const lan = await first(env, `SELECT COALESCE(MAX("LanTra"),0) + 1 n FROM "TraHang" WHERE "IDPhieuGoc" = ?1`, goc.phieu.IDPhieu);
  const idPhieu = taoId('TH');
  const phieu = {
    IDPhieu: idPhieu, Loai: l.loai, IDPhieuGoc: goc.phieu.IDPhieu, LanTra: lan.n, Ngay: ngay, MaDoiTac: goc.phieu[l.ma] || '', TenDoiTac: goc.phieu[l.ten] || '',
    LyDo: String(data.LyDo || '').trim().slice(0, 300), SoHD: String(data.SoHD || '').trim(), KyHieuHD: String(data.KyHieuHD || '').trim(),
    TongTienTruocThue: tongTienTruocThue, TongTienThue: tongTienThue, TongTien: tongTienTruocThue + tongTienThue, NguoiTao: user.TenDangNhap, Timestamp: bayGio()
  };
  try {
    await env.DB.batch([
      ...lenhThem(env.DB, 'TraHang', [phieu]), ...lenhDanhSo(env, 'TraHang', [phieu]),
      ...lenhThem(env.DB, 'TraHangCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))),
      lenhTinhTienTraLai(env, l, goc.phieu.IDPhieu), lenhTinhLaiTon(env.DB, maHHs)
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw loi('PHIEU_VUA_THAY_DOI: phiếu gốc vừa có người khác lập phiếu trả, mở lại để xem số còn trả được');
    throw e;
  }
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHs);
  phieu.SoCT = await docSoCT(env, 'TraHang', idPhieu);
  return { idPhieu, phieu, phieuGoc: await docPhieuGoc(env, l, goc.phieu.IDPhieu), tonKhoCapNhat };
}

async function xoaTraHang(env, idPhieu) {
  const p = await first(env, `SELECT * FROM "TraHang" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  const l = layLoaiTra(p.Loai);
  await chanKhoaSo(env, p.Ngay);
  const hoan = await first(env, `SELECT COUNT(*) n, COALESCE(SUM("SoTien"),0) v FROM "SoQuy" WHERE "NguonGoc" = ?1 AND "Loai" = ?2`, `${l.bang}:${p.IDPhieuGoc}`, l.loaiQuyHoan);
  const chuyen = await first(env, `SELECT COUNT(*) n FROM "CanTru" WHERE "IDPhieu" = ?1 AND "SoTien" < 0`, p.IDPhieuGoc);
  if (Number(chuyen.n)) throw loi('PHIEU_DA_HOAN_TIEN: Tiền dư của phiếu gốc đã chuyển thành ứng trước. Mở phiếu gốc, huỷ dòng đó ở phần "Các lần thanh toán" trước rồi mới xoá phiếu trả hàng.');
  if (Number(hoan.n)) throw loi(`PHIEU_DA_HOAN_TIEN: Phiếu gốc ${p.IDPhieuGoc} đã hoàn ${tienVN(hoan.v)} đ tiền hàng trả. Vào tab Sổ quỹ huỷ khoản hoàn tiền trước rồi mới xoá phiếu trả hàng.`);
  const ct = await allRaw(env, `SELECT "MaHH","SoLuongQuyDoi" FROM "TraHangCT" WHERE "IDPhieu" = ?1`, idPhieu);
  const maHHs = duyNhat(ct.map(r => r.MaHH));
  // Khách đã trả, hàng đó lại bán tiếp rồi thì xoá phiếu trả sẽ làm âm kho.
  if (l.loai === 'TraBan') kiemTraTon(ct, await layHangHoaMap(env, maHHs), false);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM "TraHangCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`DELETE FROM "TraHang" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    lenhTinhTienTraLai(env, l, p.IDPhieuGoc), lenhTinhLaiTon(env.DB, maHHs)
  ]);
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHs);
  return { deleted: true, loai: l.loai, phieuGoc: await docPhieuGoc(env, l, p.IDPhieuGoc), tonKhoCapNhat };
}

async function capNhatHoaDonTraHang(env, idPhieu, soHD, kyHieuHD) {
  const p = await first(env, `SELECT "Ngay","SoHD" FROM "TraHang" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  const so = String(soHD || '').trim();
  if (p.SoHD && so !== p.SoHD) await chanKhoaSo(env, p.Ngay);
  await run(env, `UPDATE "TraHang" SET "SoHD" = ?2, "KyHieuHD" = ?3 WHERE "IDPhieu" = ?1`, idPhieu, so, String(kyHieuHD || '').trim());
  return { updated: true };
}

// Hoàn tiền hàng trả: chỉ hoàn phần đã thu/trả DƯ của phiếu gốc. Dòng Sổ quỹ chỉ được thêm nếu phiếu còn đủ tiền dư
// (điều kiện nằm ngay trong câu INSERT) -> bấm 2 lần không hoàn 2 lần.
async function hoanTienTraHang(env, loai, idPhieu, soTien, phuongThuc, user, ngay) {
  const l = layLoaiTra(loai);
  const so = Math.round(Number(soTien) || 0);
  if (so <= 0) throw loi('SO_TIEN_KHONG_HOP_LE');
  const p = await first(env, `SELECT ${l.no} no FROM "${l.bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  const du = Math.round(-p.no);
  if (du <= 0) throw loi('KHONG_CO_TIEN_HOAN: phiếu này không có khoản nào phải hoàn');
  if (so > du) throw loi(`HOAN_QUA_SO_TIEN: chỉ còn phải hoàn ${tienVN(du)} đ`);
  const quy = banGhiSoQuy(l.loaiQuyHoan, l.nhomMuc, so, phuongThuc, `${l.bang}:${idPhieu}`, '', user.TenDangNhap, await kiemNgayTien(env, ngay));
  const cols = colsOf('SoQuy');
  const kq = await env.DB.batch([
    env.DB.prepare(`INSERT INTO "SoQuy" (${cols.map(c => `"${c}"`).join(',')}) SELECT ${cols.map((c, i) => '?' + (i + 1)).join(',')}
      WHERE EXISTS (SELECT 1 FROM "${l.bang}" WHERE "IDPhieu" = ?${cols.length + 1} AND -${l.no} >= ?${cols.length + 2} - 0.5)`).bind(...cols.map(c => giaTriCot('SoQuy', c, quy[c])), idPhieu, so),
    env.DB.prepare(`UPDATE "${l.bang}" SET "${l.cotTien}" = COALESCE("${l.cotTien}",0) - ?2 WHERE "IDPhieu" = ?1 AND EXISTS (SELECT 1 FROM "SoQuy" WHERE "IDPhieu" = ?3)`).bind(idPhieu, so, quy.IDPhieu), ...lenhDanhSo(env, 'SoQuy', [quy])
  ]);
  if (!kq[0].meta.changes) throw loi('PHIEU_VUA_THAY_DOI: số tiền phải hoàn vừa thay đổi, mở lại phiếu để xem');
  return { banGhiQuy: quy, phieuGoc: await docPhieuGoc(env, l, idPhieu) };
}

// ================== KHOÁ SỔ THEO KỲ ==================
// Số dư tại hết ngày D, tính lại từ chứng từ. Dùng khi khoá (chụp vào bảng KhoaSo) và khi kiểm lại kỳ đã khoá.
async function tinhSoDuNgay(env, D) {
  // Nợ của 1 nhóm phiếu: tổng tiền phiếu tới ngày D, trừ phần đã thu/trả không có dòng Sổ quỹ (dữ liệu cũ), trừ các khoản quỹ tới ngày D.
  const no = (bang, cotTong, cotDa, chieu, dk) => {
    const tongP = bang === 'SuaChua' ? `CASE WHEN p."TrangThai" = 'Huy' THEN 0 ELSE COALESCE(p."${cotTong}",0) END` : `COALESCE(p."${cotTong}",0)`;
    const quy = them => `(SELECT COALESCE(SUM(CASE WHEN q."Loai" = '${chieu}' THEN q."SoTien" ELSE -q."SoTien" END),0) FROM "SoQuy" q WHERE q."NguonGoc" = '${bang}:' || p."IDPhieu"${them})`;
    return `(SELECT COALESCE(SUM(CASE WHEN p."Ngay" <= ?1 THEN ${tongP} - COALESCE(p."${cotDa}",0) + ${quy('')} + (SELECT COALESCE(SUM(c."SoTien"),0) FROM "CanTru" c WHERE c."IDPhieu" = p."IDPhieu") ELSE 0 END - ${quy(` AND q."Ngay" <= ?1`)}),0) FROM "${bang}" p${dk ? ' WHERE ' + dk : ''})`;
  };
  const tra = loai => `(SELECT COALESCE(SUM("TongTien"),0) FROM "TraHang" WHERE "Loai" = '${loai}' AND "Ngay" <= ?1)`;
  // Tiền ứng trước là giảm nợ từ ngày nhận tiền; về sau trừ vào phiếu nào thì tổng nợ của đối tác không đổi.
  const ung = (goc, cong) => `(SELECT COALESCE(SUM(CASE WHEN "Loai" = '${cong}' THEN "SoTien" ELSE -"SoTien" END),0) FROM "SoQuy" WHERE "NguonGoc" LIKE '${goc}%' AND "Ngay" <= ?1)`;
  const r = await first(env, `SELECT ${no('XuatBan', 'TongTien', 'DaThu', 'Thu')} + ${no('SuaChua', 'TongTien', 'DaThu', 'Thu')} + ${no('GiaCong', 'ChiPhiGiaCong', 'DaThu', 'Thu', `p."Loai" = 'NhanGiaCongChoKhach'`)} - ${tra('TraBan')} - ${ung('UngTruoc:KH:', 'Thu')} thu,
    ${no('NhapKho', 'TongTien', 'DaTra', 'Chi')} + ${no('GiaCong', 'ChiPhiGiaCong', 'DaTra', 'Chi', `p."Loai" = 'ThueNgoaiGiaCong'`)} - ${tra('TraMua')} - ${ung('UngTruoc:NCC:', 'Chi')} tra`, D);
  const out = { PhaiThu: Math.round(r.thu), PhaiTra: Math.round(r.tra) };
  const cfg = await docConfig(env);
  const quy = await allRaw(env, `SELECT "PhuongThuc" pt, SUM(CASE WHEN "Loai" = 'Thu' THEN "SoTien" ELSE -"SoTien" END) v FROM "SoQuy" WHERE "Ngay" <= ?1 GROUP BY "PhuongThuc"`, D);
  Object.keys(KHOA_SO_DU_DAU).forEach(k => { const q = quy.find(x => x.pt === k); out[k] = Math.round((Number(cfg[KHOA_SO_DU_DAU[k]]) || 0) + (q ? Number(q.v) || 0 : 0)); });
  const nxt = await getNhapXuatTon(env, '', D);
  out.GiaTriTon = tong(nxt, x => x.gtCuoi);
  return { soDu: out, nxt };
}
const COT_SO_DU = ['TienMat', 'ChuyenKhoan', 'The', 'PhaiThu', 'PhaiTra', 'GiaTriTon'];

function kiemNgayKhoa(ngay) {
  if (!laNgayISO(ngay)) throw loi('NGAY_KHONG_HOP_LE: chọn ngày cần khoá sổ');
  // Tiền SePay báo về và thanh toán ghi trong ngày luôn mang ngày hôm nay -> không khoá hôm nay trở đi.
  if (ngay >= homNayVN()) throw loi(`NGAY_KHONG_HOP_LE: chỉ khoá được đến hết ngày hôm qua (${ngayVN(ngayLuiVN(1))}) trở về trước`);
}
async function getKhoaSo(env) {
  return { ngayKhoa: await docNgayKhoa(env), homQua: ngayLuiVN(1), lichSu: await all(env, `SELECT * FROM "KhoaSo" ORDER BY "ID" DESC LIMIT 50`) };
}
// Soát trước khi khoá: liệt kê những chỗ nên xử lý trong kỳ. Không chặn, người khoá tự quyết định.
async function soatKhoaSo(env, ngay) {
  kiemNgayKhoa(ngay);
  const db = env.DB, D = ngay;
  const cau = (sql) => db.prepare(sql).bind(D);
  const r = await db.batch([
    cau(`SELECT COALESCE("SoCT","IDPhieu") ma, "Ngay" ngay, COALESCE(NULLIF("TenKH",''),'Khách lẻ') ten FROM "XuatBan" WHERE "Ngay" <= ?1 AND ${CHUA_XUAT_HD} ORDER BY "Ngay" DESC`),
    cau(`SELECT COALESCE("SoCT","IDPhieu") ma, "Ngay" ngay, "TenNCC" ten FROM "NhapKho" WHERE "Ngay" <= ?1 AND COALESCE("SoHDMuaVao",'') = '' ORDER BY "Ngay" DESC`),
    cau(`SELECT COALESCE("SoCT","IDPhieu") ma, "Ngay" ngay, "TenKH" ten FROM "SuaChua" WHERE "Ngay" <= ?1 AND COALESCE("TrangThai",'') NOT IN ('HoanThanh','DaGiaoTra','Huy')
         UNION ALL SELECT COALESCE("SoCT","IDPhieu"), "Ngay", "TenDoiTac" FROM "GiaCong" WHERE "Ngay" <= ?1 AND COALESCE("TrangThai",'') NOT IN ('HoanThanh','DaGiao') ORDER BY 2 DESC`),
    cau(`SELECT COALESCE(q."SoCT",q."IDPhieu") ma, q."Ngay" ngay, q."MoTa" ten FROM "SoQuy" q WHERE q."Ngay" <= ?1 AND q."MoTa" LIKE '[Chưa khớp tự động]%' ORDER BY q."Ngay" DESC`),
    cau(`SELECT COALESCE(t."SoCT",t."IDPhieu") ma, t."Ngay" ngay, t."TenDoiTac" ten FROM "TraHang" t LEFT JOIN "XuatBan" x ON x."IDPhieu" = t."IDPhieuGoc"
         WHERE t."Ngay" <= ?1 AND COALESCE(t."SoHD",'') = '' AND (t."Loai" = 'TraMua' OR x."TrangThaiHD" = 'DaXuat') ORDER BY t."Ngay" DESC`)
  ]);
  const quy = await docSoQuy(env, [`q."Ngay" <= ?1`, `q."NguonGoc" <> 'TuDo'`], [D], `q."Ngay" DESC`);
  const { soDu, nxt } = await tinhSoDuNgay(env, D);
  const dong = x => `${ngayVN(x.ngay)} · ${x.ma}${x.ten ? ' · ' + x.ten : ''}`;
  const muc = (ma, tieuDe, goiY, ds, den) => ({ ma, tieuDe, goiY, so: ds.length, ds: ds.slice(0, 100), den });
  const tenQuy = { TienMat: 'Tiền mặt', ChuyenKhoan: 'Chuyển khoản', The: 'Thẻ' };
  const canhBao = [
    muc('amKho', 'Hàng bị âm kho cuối kỳ', 'Thường do thiếu phiếu nhập hoặc ghi sai đơn vị. Nên xử lý trước khi khoá.', nxt.filter(x => x.tonCuoi < 0).map(x => `${x.TenHH}: ${x.tonCuoi} ${x.DVT || ''}`), 'danhmuc'),
    muc('amQuy', 'Quỹ bị âm cuối kỳ', 'Thường do thiếu phiếu thu hoặc chưa nhập số dư đầu kỳ. Nên xử lý trước khi khoá.', Object.keys(tenQuy).filter(k => soDu[k] < 0).map(k => `${tenQuy[k]}: ${tienVN(soDu[k])} đ`), 'soquy'),
    muc('quyMoCoi', 'Khoản thu chi của phiếu đã xoá', 'Vào Sổ quỹ kiểm tra rồi huỷ các khoản này nếu không có thật.', quy.filter(q => q.MoCoi).map(q => `${ngayVN(q.Ngay)} · ${soCT(q)} · ${tienVN(q.SoTien)} đ`), 'soquy'),
    muc('tienChuaKhop', 'Tiền chuyển khoản chưa khớp phiếu', 'Tìm phiếu tương ứng để ghi nhận thanh toán.', r[3].results.map(dong), 'soquy'),
    muc('dangLam', 'Phiếu sửa chữa, gia công chưa xong', 'Khoá sổ rồi thì không thêm được linh kiện hay sửa tiền các phiếu này. Đổi trạng thái thì vẫn được.', r[2].results.map(dong), 'suachua'),
    muc('chuaHoaDon', 'Phiếu bán chưa có số hoá đơn', 'Khoá sổ rồi vẫn bổ sung được số hoá đơn, nhưng không sửa được phiếu.', r[0].results.map(dong), 'xuatban'),
    muc('nhapChuaHD', 'Phiếu nhập chưa có số hoá đơn mua vào', 'Bổ sung được sau khi khoá bằng mục Khớp số hoá đơn.', r[1].results.map(dong), 'nhapkho'),
    muc('traChuaHD', 'Phiếu trả hàng chưa có số hoá đơn', 'Bổ sung được sau khi khoá.', r[4].results.map(dong), 'trahang')
  ].filter(m => m.so);
  return { ngay: D, soDu, canhBao };
}
async function khoaSo(env, ngay, user) {
  kiemNgayKhoa(ngay);
  const cu = await docNgayKhoa(env);
  if (cu && ngay <= cu) throw loi(`DA_KHOA_ROI: sổ đang khoá đến hết ngày ${ngayVN(cu)}. Muốn lùi ngày khoá thì dùng Mở khoá sổ.`);
  // Ghi ngày khoá TRƯỚC rồi mới chụp số dư: phiếu đang lưu dở của người khác không lọt vào giữa.
  await lenhGhiConfig(env, 'NgayKhoaSo', ngay).run();
  const { soDu } = await tinhSoDuNgay(env, ngay);
  await env.DB.batch(lenhThem(env.DB, 'KhoaSo', [{ ThaoTac: 'Khoa', NgayKhoa: ngay, NgayKhoaCu: cu, LyDo: '', ...soDu, NguoiTao: user.TenDangNhap, Timestamp: bayGio() }]));
  return getKhoaSo(env);
}
async function moKhoaSo(env, ngayMoi, lyDo, user) {
  const cu = await docNgayKhoa(env);
  if (!cu) throw loi('CHUA_KHOA_SO: sổ đang không khoá');
  ngayMoi = String(ngayMoi || '');
  if (ngayMoi) { kiemNgayKhoa(ngayMoi); if (ngayMoi >= cu) throw loi('NGAY_KHONG_HOP_LE: ngày khoá mới phải trước ngày đang khoá'); }
  const ly = String(lyDo || '').trim();
  if (ly.length < 5) throw loi('THIEU_LY_DO: ghi lý do mở khoá sổ (ít nhất 5 ký tự)');
  await env.DB.batch([
    lenhGhiConfig(env, 'NgayKhoaSo', ngayMoi),
    ...lenhThem(env.DB, 'KhoaSo', [{ ThaoTac: 'MoKhoa', NgayKhoa: ngayMoi, NgayKhoaCu: cu, LyDo: ly.slice(0, 300), NguoiTao: user.TenDangNhap, Timestamp: bayGio() }])
  ]);
  return getKhoaSo(env);
}
// So số dư chụp lúc khoá với số tính lại bây giờ. Khoá đúng thì mọi số phải bằng nhau.
async function kiemLaiKyKhoa(env) {
  const ngay = await docNgayKhoa(env);
  const luc = ngay ? await first(env, `SELECT * FROM "KhoaSo" WHERE "ThaoTac" = 'Khoa' AND "NgayKhoa" = ?1 ORDER BY "ID" DESC LIMIT 1`, ngay) : null;
  if (!luc) throw loi('KHONG_CO_SO_LIEU_KHOA: ngày đang khoá không có số dư chụp lúc khoá để so');
  const { soDu } = await tinhSoDuNgay(env, ngay);
  const dong = COT_SO_DU.map(k => ({ ma: k, lucKhoa: Math.round(Number(luc[k]) || 0), bayGio: soDu[k], lech: soDu[k] - Math.round(Number(luc[k]) || 0) }));
  return { ngay, khop: dong.every(d => !d.lech), dong };
}

// ================== SỔ QUỸ ==================
const NHOM_MUC_THU = ['BanHang', 'SuaChua', 'GiaCong', 'ThuKhac'];
const NHOM_MUC_CHI = ['MuaHang', 'Luong', 'ThueMatBang', 'DienNuoc', 'HoaHong', 'ChiKhac'];

// Tên đối tác của phiếu gốc (cả 4 tiền tố đều dài 8 ký tự). NULL với dòng có phiếu gốc = phiếu đó đã bị xoá.
const SQL_DOI_TAC_PHIEU_GOC = `CASE substr(q."NguonGoc",1,8)
  WHEN 'XuatBan:' THEN (SELECT COALESCE("TenKH",'') FROM "XuatBan" WHERE "IDPhieu" = substr(q."NguonGoc",9))
  WHEN 'NhapKho:' THEN (SELECT COALESCE("TenNCC",'') FROM "NhapKho" WHERE "IDPhieu" = substr(q."NguonGoc",9))
  WHEN 'SuaChua:' THEN (SELECT COALESCE("TenKH",'') FROM "SuaChua" WHERE "IDPhieu" = substr(q."NguonGoc",9))
  WHEN 'GiaCong:' THEN (SELECT COALESCE("TenDoiTac",'') FROM "GiaCong" WHERE "IDPhieu" = substr(q."NguonGoc",9))
  WHEN 'UngTruoc' THEN CASE substr(q."NguonGoc",10,3) WHEN 'KH:' THEN (SELECT COALESCE("TenKH",'') FROM "KhachHang" WHERE "MaKH" = substr(q."NguonGoc",13))
    ELSE (SELECT COALESCE("TenNCC",'') FROM "NhaCungCap" WHERE "MaNCC" = substr(q."NguonGoc",14)) END END`;
const SQL_SO_PHIEU_GOC = `CASE substr(q."NguonGoc",1,8) ${['XuatBan', 'NhapKho', 'SuaChua', 'GiaCong'].map(b => `WHEN '${b}:' THEN (SELECT "SoCT" FROM "${b}" WHERE "IDPhieu" = substr(q."NguonGoc",9))`).join(' ')} END`;
async function docSoQuy(env, dk, thamSo, thuTu) {
  const rows = await allRaw(env, `SELECT q.*, ${SQL_DOI_TAC_PHIEU_GOC} AS "DoiTacGoc", ${SQL_SO_PHIEU_GOC} AS "SoCTGoc" FROM "SoQuy" q ${dk.length ? 'WHERE ' + dk.join(' AND ') : ''} ORDER BY ${thuTu}`, ...thamSo);
  return rows.map(r => {
    const coPhieu = /^(XuatBan|NhapKho|SuaChua|GiaCong):/.test(r.NguonGoc || '');
    return { ...chuanHoaDong(r), DoiTacGoc: r.DoiTacGoc || '', MoCoi: coPhieu && r.DoiTacGoc === null };
  });
}
async function getSoQuyList(env, tuNgay, denNgay, loai, phuongThuc) {
  const dk = [], p = [];
  if (tuNgay) { p.push(tuNgay); dk.push(`"Ngay" >= ?${p.length}`); }
  if (denNgay) { p.push(denNgay); dk.push(`"Ngay" <= ?${p.length}`); }
  if (loai) { p.push(loai); dk.push(`"Loai" = ?${p.length}`); }
  if (phuongThuc) { p.push(phuongThuc); dk.push(`"PhuongThuc" = ?${p.length}`); }
  return docSoQuy(env, dk, p, `q."Timestamp" DESC, q.rowid DESC`);
}
const KHOA_SO_DU_DAU = { TienMat: 'SoDuTienMatDauKy', ChuyenKhoan: 'SoDuChuyenKhoanDauKy', The: 'SoDuTheDauKy' };
// Sổ quỹ theo kỳ: tồn đầu kỳ, từng dòng theo thứ tự thời gian kèm số dư, tồn cuối kỳ. phuongThuc rỗng = gộp cả 3 quỹ.
async function getSoQuyKy(env, tuNgay, denNgay, phuongThuc) {
  tuNgay = tuNgay || ''; denNgay = denNgay || '9999-12-31';
  if (tuNgay > denNgay) throw loi('KHOANG_NGAY_KHONG_HOP_LE');
  if (phuongThuc && !KHOA_SO_DU_DAU[phuongThuc]) throw loi('LOAI_KHONG_HOP_LE');
  const cfg = await docConfig(env);
  let soDuDauKy = (phuongThuc ? [phuongThuc] : Object.keys(KHOA_SO_DU_DAU)).reduce((s, k) => s + (Number(cfg[KHOA_SO_DU_DAU[k]]) || 0), 0);
  const locPT = phuongThuc ? ` AND "PhuongThuc" = ?2` : '';
  const thamSoPT = phuongThuc ? [phuongThuc] : [];
  const truoc = await first(env, `SELECT COALESCE(SUM(CASE WHEN "Loai" = 'Thu' THEN "SoTien" ELSE -"SoTien" END),0) v FROM "SoQuy" WHERE "Ngay" < ?1${locPT}`, tuNgay, ...thamSoPT);
  soDuDauKy += Number(truoc.v) || 0;
  const rows = await docSoQuy(env, [`q."Ngay" >= ?1`, `q."Ngay" <= ?2`, ...(phuongThuc ? [`q."PhuongThuc" = ?3`] : [])],
    [tuNgay, denNgay, ...thamSoPT], `q."Ngay", q."Timestamp", q.rowid`);
  // 1 phiếu thu/chi trả cho nhiều phiếu hàng: sổ quỹ chỉ ghi 1 dòng với tổng tiền.
  const gop = [], theoNhom = {};
  rows.forEach(r => {
    const n = r.MaNhom && theoNhom[r.MaNhom];
    if (n) { n.SoTien += Number(r.SoTien) || 0; n.CacPhieu.push(r.SoCTGoc || ''); return; }
    const x = { ...r, SoTien: Number(r.SoTien) || 0, CacPhieu: [r.SoCTGoc || ''] };
    if (r.MaNhom) theoNhom[r.MaNhom] = x;
    gop.push(x);
  });
  let soDu = soDuDauKy, tongThu = 0, tongChi = 0;
  const dong = gop.map(r => {
    const so = Number(r.SoTien) || 0;
    if (r.Loai === 'Thu') { tongThu += so; soDu += so; } else { tongChi += so; soDu -= so; }
    return { ...r, soDu };
  });
  return { soDuDauKy, dong, tongThu, tongChi, soDuCuoiKy: soDu };
}
// ================== PHIẾU THU / PHIẾU CHI CHO ĐỐI TÁC, ỨNG TRƯỚC, CẤN TRỪ ==================
const COT_NO = { XuatBan: ['TongTien', 'DaThu', NO_BAN], NhapKho: ['TongTien', 'DaTra', NO_MUA], SuaChua: ['TongTien', 'DaThu'], GiaCong: ['ChiPhiGiaCong', null] };
const cotDa = (bang, loaiDT) => (bang === 'GiaCong' ? (loaiDT === 'KH' ? 'DaThu' : 'DaTra') : COT_NO[bang][1]);
const bieuThucNo = (bang, loaiDT) => COT_NO[bang][2] || `(COALESCE("${COT_NO[bang][0]}",0) - COALESCE("${cotDa(bang, loaiDT)}",0))`;
// Cộng (hoặc trừ) "đã thu / đã trả" của nhiều phiếu cùng 1 bảng trong 1 câu. ds: [{ id, so }]
const lenhCongDa = (env, bang, cot, ds, dk = '', thamSo = []) => env.DB.prepare(`UPDATE "${bang}" SET "${cot}" = COALESCE("${cot}",0) + (SELECT SUM(json_extract(value,'$.so')) FROM json_each(?1) WHERE json_extract(value,'$.id') = "${bang}"."IDPhieu")
  WHERE "IDPhieu" IN (SELECT json_extract(value,'$.id') FROM json_each(?1))${dk}`).bind(JSON.stringify(ds), ...thamSo);
const sqlConUng = (loaiDT, goc, ma) => `(SELECT COALESCE(SUM(CASE WHEN "Loai" = '${loaiDT === 'KH' ? 'Thu' : 'Chi'}' THEN "SoTien" ELSE -"SoTien" END),0) FROM "SoQuy" WHERE "NguonGoc" = ${goc})
  - (SELECT COALESCE(SUM("SoTien"),0) FROM "CanTru" WHERE "LoaiDT" = '${loaiDT}' AND "MaDoiTac" = ${ma})`;
const theoBang = ds => { const m = {}; ds.forEach(x => { (m[x.bang] = m[x.bang] || []).push(x); }); return Object.entries(m); };

// Thu tiền khách / trả tiền nhà cung cấp: 1 lần tiền chia cho nhiều phiếu, phần dư (nếu đồng ý) ghi ứng trước.
// PhuongThuc 'UngTruoc' = không có tiền mới, trừ vào tiền đối tác đã ứng.
const DAU_CHUA_KHOP = '[Chưa khớp tự động]';
async function saveThanhToan(env, data, user) {
  data = data || {};
  // Gán 1 khoản tiền ĐÃ nằm trong Sổ quỹ (chuyển khoản chưa khớp) vào phiếu: số tiền, ngày, phương thức lấy theo khoản đó,
  // không sinh thêm tiền. Phần chưa gán vẫn là khoản chưa khớp.
  let gan = null;
  if (data.idKhoanGan) {
    if (!laKeToan(user)) throw loi('KHONG_CO_QUYEN');
    gan = await first(env, `SELECT * FROM "SoQuy" WHERE "IDPhieu" = ?1`, data.idKhoanGan);
    if (!gan || gan.Loai !== 'Thu' || gan.NhomMuc !== 'ThuKhac' || !['', 'TuDo'].includes(gan.NguonGoc || '') || !String(gan.MoTa || '').startsWith(DAU_CHUA_KHOP)) throw loi('PHIEU_VUA_THAY_DOI: khoản này đã được gán hoặc không còn trong Sổ quỹ, tải lại Sổ quỹ');
    if (data.loaiDT !== 'KH') throw loi('LOAI_KHONG_HOP_LE');
    data = { ...data, SoTien: gan.SoTien, Ngay: gan.Ngay, PhuongThuc: gan.PhuongThuc };
  }
  const loaiDT = loaiDTHopLe(data.loaiDT), so = Math.round(Number(data.SoTien) || 0), dungUng = data.PhuongThuc === 'UngTruoc';
  if (so <= 0) throw loi('SO_TIEN_KHONG_HOP_LE');
  if (!dungUng && !KHOA_SO_DU_DAU[data.PhuongThuc]) throw loi('LOAI_KHONG_HOP_LE');
  const ngay = await kiemNgayTien(env, dungUng ? '' : data.Ngay);
  if (data.khoaGui && await first(env, `SELECT 1 co FROM "GuiMotLan" WHERE "Khoa" = ?1`, String(data.khoaGui).slice(0, 80))) throw loi('DA_GHI_ROI: khoản này đã được ghi, không ghi thêm lần nữa');
  const tt = await getThongTinNo(env, loaiDT, data.khoa);
  const daCo = new Set(), chia = (data.phanBo || []).filter(x => x && Number(x.soTien)).map(x => {
    const p = tt.phieu.find(y => y.bang === x.bang && y.idPhieu === x.idPhieu), v = Math.round(Number(x.soTien));
    if (!p) throw loi('PHIEU_VUA_THAY_DOI: có phiếu không còn nợ hoặc không thuộc đối tác này, mở lại để xem số mới');
    if (daCo.has(p.bang + p.idPhieu)) throw loi('TRUNG_PHIEU: một phiếu bị chia tiền 2 lần');
    daCo.add(p.bang + p.idPhieu);
    if (v <= 0 || v > p.conNo) throw loi(`SO_TIEN_KHONG_HOP_LE: phiếu ${p.soCT} chỉ còn nợ ${tienVN(p.conNo)} đ`);
    return { bang: p.bang, id: p.idPhieu, so: v };
  });
  if (chia.length > 60) throw loi('QUA_NHIEU_DONG: mỗi lần tối đa 60 phiếu, chia thành 2 lần');
  const daChia = tong(chia, x => x.so), du = so - daChia;
  if (du < 0) throw loi('SO_TIEN_KHONG_HOP_LE: số chia cho các phiếu lớn hơn số tiền');
  const tenNguoi = user.TenDangNhap, ts = bayGio();
  // Sau khi ghi, không phiếu nào được âm nợ (người khác vừa thu cùng phiếu thì cả giao dịch bị huỷ).
  const kiemSau = theoBang(chia).map(([bang, ds]) => ({ sql: `SELECT 1 FROM "${bang}" WHERE "IDPhieu" IN (SELECT value FROM json_each(?2)) AND ${bieuThucNo(bang, loaiDT)} < -0.5`, thamSo: [JSON.stringify(ds.map(x => x.id))] }));
  const congDa = theoBang(chia).map(([bang, ds]) => lenhCongDa(env, bang, cotDa(bang, loaiDT), ds.map(({ id, so: v }) => ({ id, so: v }))));

  if (dungUng) {
    if (!tt.ma) throw loi('KHONG_CO_UNG_TRUOC');
    if (du) throw loi('SO_TIEN_KHONG_HOP_LE: chọn đủ phiếu để trừ hết số tiền này');
    if (so > tt.ungTruoc) throw loi(`HET_UNG_TRUOC: tiền ứng trước chỉ còn ${tienVN(tt.ungTruoc)} đ`);
    const ct = chia.map(x => ({ IDCanTru: taoId('CT'), Ngay: ngay, LoaiDT: loaiDT, MaDoiTac: tt.ma, Bang: x.bang, IDPhieu: x.id, SoTien: x.so, NguoiTao: tenNguoi, Timestamp: ts }));
    kiemSau.push({ sql: `SELECT 1 WHERE ${sqlConUng(loaiDT, '?2', '?3')} < -0.5`, thamSo: [`UngTruoc:${loaiDT}:${tt.ma}`, tt.ma] });
    await ghiTienMotLan(env, data.khoaGui, [...lenhThem(env.DB, 'CanTru', ct), ...congDa], kiemSau);
    return { soTien: so, soPhieu: chia.length, ungTruoc: 0, canTru: true };
  }
  if (gan && !chia.length && !data.choUngTruoc) throw loi('SO_TIEN_KHONG_HOP_LE: chọn ít nhất một phiếu để gán');
  if (du && !data.choUngTruoc && !gan) throw loi(`CON_DU_TIEN: còn ${tienVN(du)} đ chưa chia cho phiếu nào`);
  if (du && data.choUngTruoc && !tt.ma) throw loi('KHONG_GHI_UNG_TRUOC: đối tác này chưa có trong danh mục nên không ghi ứng trước được. Thêm vào danh mục trước.');
  const loaiQuy = loaiDT === 'KH' ? 'Thu' : 'Chi';
  const rows = chia.map(x => banGhiSoQuy(loaiQuy, NHOM_MUC_THEO_BANG[x.bang], x.so, data.PhuongThuc, `${x.bang}:${x.id}`, String(data.MoTa || '').slice(0, 300), tenNguoi, ngay));
  if (du && data.choUngTruoc) rows.push(banGhiSoQuy(loaiQuy, loaiDT === 'KH' ? 'KhachUngTruoc' : 'UngTruocNCC', du, data.PhuongThuc, `UngTruoc:${loaiDT}:${tt.ma}`, String(data.MoTa || '').slice(0, 300), tenNguoi, ngay));
  if (rows.length > 1) rows.forEach(x => { x.MaNhom = rows[0].IDPhieu; });
  if (gan) {
    // Dòng đầu dùng lại mã và số của khoản gốc: 2 người cùng gán 1 khoản thì người sau trùng khoá, cả giao dịch bị huỷ.
    const moTa = String(gan.MoTa || '').slice(0, 300);
    rows.forEach(x => { x.MoTa = moTa; x.SoCT = gan.SoCT || null; });
    Object.assign(rows[0], { IDPhieu: gan.IDPhieu, Timestamp: gan.Timestamp });
    if (rows.length > 1) rows.forEach(x => { x.MaNhom = gan.IDPhieu; });
    const conLai = du && !data.choUngTruoc ? [banGhiSoQuy('Thu', 'ThuKhac', du, data.PhuongThuc, 'TuDo', moTa, gan.NguoiTao, ngay)] : [];
    try {
      await ghiTienMotLan(env, data.khoaGui, [env.DB.prepare(`DELETE FROM "SoQuy" WHERE "IDPhieu" = ?1 AND COALESCE("NguonGoc",'') IN ('','TuDo')`).bind(gan.IDPhieu),
        ...lenhThem(env.DB, 'SoQuy', [...rows, ...conLai]), ...lenhDanhSo(env, 'SoQuy', conLai), ...congDa], kiemSau);
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) throw loi('PHIEU_VUA_THAY_DOI: khoản này vừa được người khác gán, tải lại Sổ quỹ');
      throw e;
    }
    return { idPhieu: gan.IDPhieu, soCT: gan.SoCT, soTien: so, soPhieu: chia.length, ungTruoc: data.choUngTruoc ? du : 0, conLai: conLai.length ? du : 0, gan: true };
  }
  await ghiTienMotLan(env, data.khoaGui, [...lenhThem(env.DB, 'SoQuy', rows), ...lenhDanhSo(env, 'SoQuy', rows), ...congDa], kiemSau);
  return { idPhieu: rows[0].IDPhieu, soCT: await docSoCT(env, 'SoQuy', rows[0].IDPhieu), soTien: so, soPhieu: chia.length, ungTruoc: du };
}

// Trả lại tiền ứng trước chưa dùng (cho khách / nhà cung cấp trả lại mình).
async function hoanUngTruoc(env, data, user) {
  data = data || {};
  const loaiDT = loaiDTHopLe(data.loaiDT), so = Math.round(Number(data.SoTien) || 0), ma = String(data.khoa || '');
  if (so <= 0) throw loi('SO_TIEN_KHONG_HOP_LE');
  const ngay = await kiemNgayTien(env, data.Ngay), con = Math.round((await docUngTruoc(env))[loaiDT].get(ma) || 0);
  if (so > con) throw loi(`HET_UNG_TRUOC: tiền ứng trước chỉ còn ${tienVN(con)} đ`);
  const goc = `UngTruoc:${loaiDT}:${ma}`, q = banGhiSoQuy(loaiDT === 'KH' ? 'Chi' : 'Thu', loaiDT === 'KH' ? 'TraLaiUngTruoc' : 'NccTraLaiUng', so, data.PhuongThuc, goc, String(data.MoTa || '').slice(0, 300), user.TenDangNhap, ngay);
  await ghiTienMotLan(env, data.khoaGui, [...lenhThem(env.DB, 'SoQuy', [q]), ...lenhDanhSo(env, 'SoQuy', [q])], [{ sql: `SELECT 1 WHERE ${sqlConUng(loaiDT, '?2', '?3')} < -0.5`, thamSo: [goc, ma] }]);
  return { soCT: await docSoCT(env, 'SoQuy', q.IDPhieu), soTien: so };
}

// Phiếu đang thu/trả dư (thường do trả hàng): không hoàn tiền mà giữ lại làm ứng trước cho đơn sau.
async function chuyenDuVaoUngTruoc(env, loai, idPhieu, user, khoaGui) {
  const l = layLoaiTra(loai), loaiDT = l.loai === 'TraBan' ? 'KH' : 'NCC';
  const p = await first(env, `SELECT "${l.ma}" ma, ${l.no} no FROM "${l.bang}" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!p) throw loi('KHONG_TIM_THAY_PHIEU');
  const du = Math.round(-p.no);
  if (du <= 0) throw loi('KHONG_CO_TIEN_HOAN: phiếu này không có tiền dư');
  const [bang, idField] = BANG_DOI_TAC[loaiDT];
  if (!p.ma || !(await first(env, `SELECT 1 co FROM "${bang}" WHERE "${idField}" = ?1`, p.ma))) throw loi('KHONG_GHI_UNG_TRUOC: phiếu không gắn với đối tác trong danh mục nên không giữ làm ứng trước được');
  await ghiTienMotLan(env, khoaGui, [
    ...lenhThem(env.DB, 'CanTru', [{ IDCanTru: taoId('CT'), Ngay: homNayVN(), LoaiDT: loaiDT, MaDoiTac: p.ma, Bang: l.bang, IDPhieu: idPhieu, SoTien: -du, NguoiTao: user.TenDangNhap, Timestamp: bayGio() }]),
    lenhCongDa(env, l.bang, l.cotTien, [{ id: idPhieu, so: -du }])
  ], [{ sql: `SELECT 1 FROM "${l.bang}" WHERE "IDPhieu" = ?2 AND ${l.no} > 0.5`, thamSo: [idPhieu] }]);
  return { soTien: du, phieuGoc: await docPhieuGoc(env, l, idPhieu) };
}
async function huyCanTru(env, id) {
  const c = await first(env, `SELECT * FROM "CanTru" WHERE "IDCanTru" = ?1`, id);
  if (!c) throw loi('KHONG_TIM_THAY');
  const so = Number(c.SoTien) || 0, cot = cotDa(c.Bang, c.LoaiDT);
  if (so > 0) {
    const p = await first(env, `SELECT COALESCE("${cot}",0) da FROM "${c.Bang}" WHERE "IDPhieu" = ?1`, c.IDPhieu);
    if (p && p.da < so - 0.5) throw loi('PHIEU_DA_HOAN_TIEN: Tiền của phiếu này đã được hoàn lại. Huỷ khoản hoàn tiền trước rồi mới huỷ dòng trừ ứng trước.');
  } else if (((await docUngTruoc(env))[c.LoaiDT].get(c.MaDoiTac) || 0) < -so - 0.5) throw loi('UNG_TRUOC_DA_DUNG: Khoản ứng trước này đã được dùng. Huỷ các lần dùng ứng trước rồi mới huỷ dòng này.');
  await env.DB.batch([
    lenhCongDa(env, c.Bang, cot, [{ id: c.IDPhieu, so: -so }], ` AND EXISTS (SELECT 1 FROM "CanTru" WHERE "IDCanTru" = ?2)`, [id]),
    env.DB.prepare(`DELETE FROM "CanTru" WHERE "IDCanTru" = ?1`).bind(id)
  ]);
  return { huy: true, soTien: so };
}
async function getLichSuThanhToan(env, bang, idPhieu) {
  if (!COT_NO[bang]) throw loi('BANG_KHONG_HOP_LE');
  const [q, c] = await env.DB.batch([
    env.DB.prepare(`SELECT q."IDPhieu" id, q."SoCT" soCT, q."Ngay" ngay, q."Loai" loai, q."SoTien" soTien, q."PhuongThuc" phuongThuc, q."MoTa" moTa, q."Timestamp" ts,
      CASE WHEN q."MaNhom" IS NULL THEN 1 ELSE (SELECT COUNT(*) FROM "SoQuy" n WHERE n."MaNhom" = q."MaNhom") END soDong FROM "SoQuy" q WHERE q."NguonGoc" = ?1`).bind(`${bang}:${idPhieu}`),
    env.DB.prepare(`SELECT "IDCanTru" id, "Ngay" ngay, "SoTien" soTien, "Timestamp" ts FROM "CanTru" WHERE "IDPhieu" = ?1`).bind(idPhieu)
  ]);
  return [...q.results.map(x => ({ ...chuanHoaDong(x), kieu: 'quy' })), ...c.results.map(x => ({ ...chuanHoaDong(x), kieu: 'canTru' }))].sort((a, b) => String(a.ngay).localeCompare(String(b.ngay)) || String(a.ts).localeCompare(String(b.ts)));
}

// Huỷ 1 khoản thu/chi đã ghi (ghi nhầm): xoá dòng Sổ quỹ và trừ lại "Đã thu/Đã trả" trong CÙNG 1 giao dịch. Phiếu thu/chi trả cho
// nhiều phiếu hàng thì huỷ cả phiếu thu/chi đó, không huỷ lẻ từng phần (số tiền trên phiếu thu phải khớp tiền thật đã nhận).
async function huyThanhToan(env, idKhoan, user) {
  const q0 = await first(env, `SELECT * FROM "SoQuy" WHERE "IDPhieu" = ?1`, idKhoan);
  if (!q0) throw loi('KHONG_TIM_THAY');
  const ds = q0.MaNhom ? await allRaw(env, `SELECT * FROM "SoQuy" WHERE "MaNhom" = ?1`, q0.MaNhom) : [q0];
  const tru = {}, thieuUng = {};
  for (const q of ds) {
    const so = Number(q.SoTien) || 0, u = /^UngTruoc:(KH|NCC):(.+)$/.exec(q.NguonGoc || '');
    await chanKhoaSo(env, q.Ngay);
    if (u) { if (q.Loai === (u[1] === 'KH' ? 'Thu' : 'Chi')) thieuUng[u[1] + ':' + u[2]] = (thieuUng[u[1] + ':' + u[2]] || 0) + so; continue; }
    const m = /^(XuatBan|NhapKho|SuaChua|GiaCong):(.+)$/.exec(q.NguonGoc || '');
    if (!m) throw loi('KHONG_PHAI_THANH_TOAN_PHIEU');
    const [, bang, idPhieu] = m;
    // Phiếu bán có dòng Chi = tiền đã hoàn cho khách; phiếu nhập có dòng Thu = nhà cung cấp đã hoàn cho mình (xem hoanTienTraHang).
    const laHoan = (bang === 'XuatBan' && q.Loai === 'Chi') || (bang === 'NhapKho' && q.Loai === 'Thu');
    if (bang === 'SuaChua' && q.Loai !== 'Thu') throw loi('LOAI_TIEN_KHONG_HOP_LE');
    const cot = (laHoan ? bang === 'XuatBan' : q.Loai === 'Thu') ? 'DaThu' : 'DaTra';
    if (!laHoan) {
      const p = await first(env, `SELECT COALESCE("${cot}",0) da, (SELECT COUNT(*) FROM "SoQuy" WHERE "NguonGoc" = ?2 AND "Loai" <> ?3) + (SELECT COUNT(*) FROM "CanTru" WHERE "IDPhieu" = ?1 AND "SoTien" < 0) hoan FROM "${bang}" WHERE "IDPhieu" = ?1`, idPhieu, q.NguonGoc, q.Loai);
      if (p && Number(p.hoan) && Number(p.da) < so - 0.5) throw loi('PHIEU_DA_HOAN_TIEN: Phiếu đã có khoản hoàn tiền (hoặc chuyển thành ứng trước) lấy từ khoản này. Huỷ khoản đó trước rồi mới huỷ khoản này.');
    }
    const k = bang + '|' + cot; (tru[k] = tru[k] || []).push({ id: idPhieu, so: laHoan ? so : -so });
  }
  if (Object.keys(thieuUng).length) {
    const ung = await docUngTruoc(env);
    for (const [k, so] of Object.entries(thieuUng)) { const [l, ...ma] = k.split(':'); if ((ung[l].get(ma.join(':')) || 0) < so - 0.5) throw loi('UNG_TRUOC_DA_DUNG: Tiền ứng trước của khoản này đã được dùng để trả cho phiếu khác. Mở phiếu đó, huỷ dòng trừ ứng trước rồi mới huỷ khoản này.'); }
  }
  const tongTien = tong(ds, q => q.SoTien);
  const traVe = ds.every(q => q.Loai === 'Thu' && String(q.MoTa || '').startsWith(DAU_CHUA_KHOP));
  const giuLai = q0.MaNhom || q0.IDPhieu;
  await env.DB.batch([
    // Trừ tiền TRƯỚC khi xoá dòng, kèm điều kiện dòng còn đó -> bấm 2 lần không trừ 2 lần.
    ...Object.entries(tru).map(([k, x]) => { const [bang, cot] = k.split('|'); return lenhCongDa(env, bang, cot, x, ` AND EXISTS (SELECT 1 FROM "SoQuy" WHERE "IDPhieu" = ?2 AND "NguonGoc" = ?3)`, [idKhoan, q0.NguonGoc]); }),
    ...Object.entries(tru).map(([k, x]) => { const [bang, cot] = k.split('|'); return env.DB.prepare(`UPDATE "${bang}" SET "${cot}" = 0 WHERE "IDPhieu" IN (SELECT json_extract(value,'$.id') FROM json_each(?1)) AND "${cot}" < 0`).bind(JSON.stringify(x)); }),
    // Khoản do ngân hàng báo về rồi mới gán tay: huỷ là gỡ khỏi phiếu, tiền vẫn ở Sổ quỹ dưới dạng chưa khớp.
    ...(traVe ? [env.DB.prepare(`UPDATE "SoQuy" SET "NguonGoc" = 'TuDo', "NhomMuc" = 'ThuKhac', "MaNhom" = NULL, "SoTien" = ?2 WHERE "IDPhieu" = ?1`).bind(giuLai, tongTien)] : []),
    env.DB.prepare(`DELETE FROM "SoQuy" WHERE "IDPhieu" IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ds.map(q => q.IDPhieu).filter(id => !traVe || id !== giuLai))),
    lenhNhatKy(env, user.TenDangNhap, 'huyThanhToan', `${soCT(q0)}: ${q0.Loai} ${tienVN(tongTien)} đ ngày ${ngayVN(q0.Ngay)} của ${ds.map(q => q.NguonGoc).join(', ')}`)
  ]);
  const m0 = String(q0.NguonGoc).split(':');
  return { huy: true, bang: m0[0], idPhieu: m0[1], soTien: tongTien, soDong: ds.length, traVe };
}
async function saveThuChiTuDo(env, data, user) {
  data = data || {};
  if (!['Thu', 'Chi'].includes(data.Loai)) throw loi('LOAI_KHONG_HOP_LE');
  if (!data.SoTien || Number(data.SoTien) <= 0) throw loi('SO_TIEN_KHONG_HOP_LE');
  const ngay = await kiemNgayTien(env, data.Ngay);
  const ds = data.Loai === 'Thu' ? NHOM_MUC_THU : NHOM_MUC_CHI;
  const nhomMuc = ds.includes(data.NhomMuc) ? data.NhomMuc : (data.Loai === 'Thu' ? 'ThuKhac' : 'ChiKhac');
  const phieu = banGhiSoQuy(data.Loai, nhomMuc, Number(data.SoTien), data.PhuongThuc, 'TuDo', data.MoTa || '', user.TenDangNhap, ngay);
  await env.DB.batch([...lenhThem(env.DB, 'SoQuy', [phieu]), ...lenhDanhSo(env, 'SoQuy', [phieu])]);
  phieu.SoCT = await docSoCT(env, 'SoQuy', phieu.IDPhieu);
  return { idPhieu: phieu.IDPhieu, phieu };
}
async function xoaThuChiTuDo(env, idPhieu) {
  const found = await first(env, `SELECT "NguonGoc","Ngay" FROM "SoQuy" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!found) throw loi('KHONG_TIM_THAY');
  await chanKhoaSo(env, found.Ngay);
  if (found.NguonGoc !== 'TuDo') throw loi('CHI_XOA_DUOC_KHOAN_TU_DO');
  await run(env, `DELETE FROM "SoQuy" WHERE "IDPhieu" = ?1`, idPhieu);
  return { deleted: true };
}
async function getSoDuQuy(env) {
  const rows = await allRaw(env, `SELECT "PhuongThuc" pt, "Loai" loai, COALESCE(SUM("SoTien"),0) tong FROM "SoQuy" GROUP BY "PhuongThuc","Loai"`);
  const cfg = await docConfig(env);
  const gop = (pt, key) => {
    const thu = rows.filter(r => r.pt === pt && r.loai === 'Thu').reduce((s, r) => s + (Number(r.tong) || 0), 0);
    const chi = rows.filter(r => r.pt === pt && r.loai === 'Chi').reduce((s, r) => s + (Number(r.tong) || 0), 0);
    const soDuDauKy = Number(cfg[key]) || 0;
    return { thu, chi, soDuDauKy, soDu: soDuDauKy + thu - chi };
  };
  return { tienMat: gop('TienMat', 'SoDuTienMatDauKy'), chuyenKhoan: gop('ChuyenKhoan', 'SoDuChuyenKhoanDauKy'), the: gop('The', 'SoDuTheDauKy') };
}
async function capNhatSoDuDauKy(env, data) {
  data = data || {};
  const lenh = [];
  const khoa = await docNgayKhoa(env);
  if (khoa) {
    const cfg = await docConfig(env);
    if (Object.keys(KHOA_SO_DU_DAU).some(k => data[k] != null && (Number(data[k]) || 0) !== (Number(cfg[KHOA_SO_DU_DAU[k]]) || 0))) throw loiKhoaSo(khoa, 'không đổi được số dư đầu kỳ của quỹ');
  }
  if (data.TienMat != null) lenh.push(lenhGhiConfig(env, 'SoDuTienMatDauKy', Number(data.TienMat) || 0));
  if (data.ChuyenKhoan != null) lenh.push(lenhGhiConfig(env, 'SoDuChuyenKhoanDauKy', Number(data.ChuyenKhoan) || 0));
  if (data.The != null) lenh.push(lenhGhiConfig(env, 'SoDuTheDauKy', Number(data.The) || 0));
  if (lenh.length) await env.DB.batch(lenh);
  return { updated: true };
}

// ================== CẤU HÌNH THANH TOÁN / SEPAY ==================
async function getThongTinNganHangCoBan(env) {
  const c = await docConfig(env);
  return { bankBin: c.BankBin || '', bankAccountNumber: c.BankAccountNumber || '', bankAccountName: c.BankAccountName || '' };
}
async function getCauHinhThanhToan(env, origin) {
  const c = await docConfig(env);
  let webhookSecret = c.SePayWebhookSecret;
  if (!webhookSecret) { webhookSecret = crypto.randomUUID(); await lenhGhiConfig(env, 'SePayWebhookSecret', webhookSecret).run(); }
  return {
    bankBin: c.BankBin || '', bankAccountNumber: c.BankAccountNumber || '', bankAccountName: c.BankAccountName || '',
    webhookSecret, webhookUrl: `${origin}/webhook/sepay?secret=${encodeURIComponent(webhookSecret)}`
  };
}
async function capNhatCauHinhThanhToan(env, data) {
  data = data || {};
  const lenh = [];
  if (data.bankBin != null) lenh.push(lenhGhiConfig(env, 'BankBin', data.bankBin));
  if (data.bankAccountNumber != null) lenh.push(lenhGhiConfig(env, 'BankAccountNumber', data.bankAccountNumber));
  if (data.bankAccountName != null) lenh.push(lenhGhiConfig(env, 'BankAccountName', data.bankAccountName));
  if (lenh.length) await env.DB.batch(lenh);
  return { updated: true };
}

// Khách gõ tay số chứng từ (XB26-0042, ngân hàng thường bỏ dấu gạch thành XB260042) thay vì quét QR có mã phiếu dài.
// Số gõ tay dễ nhầm nên chỉ tự ghi khi nội dung trỏ tới đúng 1 phiếu và tiền không quá số còn nợ; còn lại để đối chiếu tay.
// Sửa phiếu nhập (trước đây phải xoá rồi lập lại). Cùng điều kiện với xoá: không thuộc kỳ khoá sổ, chưa có phiếu trả hàng;
// tiền đã trả nhà cung cấp giữ nguyên. Giá vốn bình quân tính lại theo sổ; giá vốn đã ghi trên các dòng bán cũ không đổi.
async function suaPhieuNhap(env, idPhieu, data) {
  data = data || {};
  const items = data.items || [];
  if (!items.length) throw loi('KHONG_CO_HANG_HOA');
  const cu = await first(env, `SELECT * FROM "NhapKho" WHERE "IDPhieu" = ?1`, idPhieu);
  if (!cu) throw loi('KHONG_TIM_THAY_PHIEU');
  const ngay = data.Ngay || cu.Ngay;
  if (ngay !== cu.Ngay) kiemNgayChungTu(ngay);
  await chanKhoaSo(env, cu.Ngay, ngay);
  await chanNeuCoTraHang(env, idPhieu, 'sửa');
  await chanDoiDoiTac(env, idPhieu, cu.MaNCC, data.MaNCC);
  if (!data.choPhepTrungSoHD) await kiemTraTrungHoaDonNhap(env, { ...data, Ngay: ngay }, idPhieu);
  const ctCu = await allRaw(env, `SELECT "MaHH","SoLuongQuyDoi" FROM "NhapKhoCT" WHERE "IDPhieu" = ?1`, idPhieu);
  const hhMap = await layHangHoaMap(env, duyNhat([...ctCu.map(r => r.MaHH), ...items.map(i => i.MaHH)]));
  const dong = items.map(it => lapDongCT(it, hhMap[it.MaHH]));
  const doi = {};
  ctCu.forEach(r => { doi[r.MaHH] = (doi[r.MaHH] || 0) - (Number(r.SoLuongQuyDoi) || 0); });
  dong.forEach(d => { doi[d.MaHH] = (doi[d.MaHH] || 0) + d.SoLuongQuyDoi; });
  // Giảm số lượng nhập của hàng đã bán thì kho âm: báo rõ, chỉ lưu khi người dùng xác nhận.
  const giam = Object.keys(doi).filter(ma => hhMap[ma] && hhMap[ma].Loai === 'HangHoa' && doi[ma] < -1e-9);
  if (!data.choPhepTonKhoAm) {
    const am = giam.filter(ma => (Number(hhMap[ma].TonKho) || 0) + doi[ma] < -0.00001);
    if (am.length) throw loi(`TON_KHO_SE_AM: Hàng của phiếu ${soCT(cu)} đã xuất bớt nên sửa như vậy sẽ âm kho: ${am.slice(0, 5).map(ma => `${hhMap[ma].TenHH} (còn ${lamTron4(hhMap[ma].TonKho)}, giảm ${lamTron4(-doi[ma])} ${hhMap[ma].DVT || ''})`).join('; ')}.`);
  }
  const tongTienTruocThue = tong(dong, d => d.ThanhTien), tongTienThue = tong(dong, d => d.TienThue);
  const tongTien = tongTienTruocThue + tongTienThue;
  const han = data.HanThanhToan === undefined ? cu.HanThanhToan : kiemHan(data.HanThanhToan, ngay);
  const maHHs = Object.keys(doi);
  await ghiCoKiemTon(env, [
    env.DB.prepare(`DELETE FROM "NhapKhoCT" WHERE "IDPhieu" = ?1`).bind(idPhieu),
    env.DB.prepare(`UPDATE "NhapKho" SET "Ngay"=?2,"MaNCC"=?3,"TenNCC"=?4,"SoHDMuaVao"=?5,"GhiChu"=?6,"TongTienTruocThue"=?7,"TongTienThue"=?8,"TongTien"=?9,"HanThanhToan"=?10 WHERE "IDPhieu"=?1`)
      .bind(idPhieu, ngay, data.MaNCC || '', data.TenNCC || '', data.SoHDMuaVao || '', data.GhiChu || '', tongTienTruocThue, tongTienThue, tongTien, han || null),
    ...lenhDoiNam(env, 'NhapKho', cu, ngay),
    ...lenhThem(env.DB, 'NhapKhoCT', dong.map(d => ({ ...d, IDPhieu: idPhieu }))),
    lenhTinhLaiTon(env.DB, maHHs)
  ], giam.map(ma => ({ MaHH: ma, SoLuongQuyDoi: 1 })), !!data.choPhepTonKhoAm);
  const tonKhoCapNhat = await sauKhiGhiKho(env, maHHs);
  const phieu = await first(env, `SELECT * FROM "NhapKho" WHERE "IDPhieu" = ?1`, idPhieu);
  return { idPhieu, phieu: chuanHoaDong(phieu), tonKhoCapNhat };
}

// ================== TRA CỨU BẢO HÀNH (theo khách, số điện thoại, số máy, số phiếu, số hoá đơn, tên hàng) ==================
const boDauTim = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
function congThang(ngay, thang) {
  const [y, m, d] = String(ngay).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  const t = y * 12 + (m - 1) + thang, y2 = Math.floor(t / 12), m2 = t % 12 + 1;
  return `${y2}-${p2(m2)}-${p2(Math.min(d, new Date(Date.UTC(y2, m2, 0)).getUTCDate()))}`;
}
async function traBaoHanh(env, tuKhoa) {
  const q = String(tuKhoa || '').trim().slice(0, 100);
  if (q.length < 2) throw loi('TU_KHOA_NGAN: gõ ít nhất 2 ký tự');
  const k = boDauTim(q), so = /^[\d\s.+-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const kh = await allRaw(env, `SELECT "MaKH","TenKH","SDT" FROM "KhachHang"`);
  const maKH = kh.filter(x => boDauTim(x.TenKH).includes(k) || (so.length >= 4 && String(x.SDT || '').replace(/\D/g, '').includes(so))).map(x => x.MaKH);
  const maHH = (await allRaw(env, `SELECT "MaHH","TenHH" FROM "HangHoa" WHERE "Loai" = 'HangHoa'`)).filter(x => boDauTim(x.TenHH).includes(k)).map(x => x.MaHH);
  const [ban, sua] = await env.DB.batch([
    env.DB.prepare(`SELECT c."TenHH" ten, c."SoLuong" sl, c."DVT" dvt, c."SoSerial" serial, c."BaoHanhThang" thang, h."BaoHanhThang" thangDM, x."Ngay" ngay, x."SoCT" soCT, x."IDPhieu" id, x."SoHDDT" soHD, x."TenKH" tenKH, k."SDT" sdt,
        (SELECT COALESCE(SUM(t."SoLuong"),0) FROM "TraHangCT" t JOIN "TraHang" p ON p."IDPhieu" = t."IDPhieu" WHERE t."IDCTGoc" = c."ID" AND p."Loai" = 'TraBan') daTra
      FROM "XuatBanCT" c JOIN "XuatBan" x ON x."IDPhieu" = c."IDPhieu" JOIN "HangHoa" h ON h."MaHH" = c."MaHH" AND h."Loai" = 'HangHoa' LEFT JOIN "KhachHang" k ON k."MaKH" = x."MaKH"
      WHERE instr(upper(COALESCE(c."SoSerial",'')), upper(?1)) > 0 OR instr(upper(COALESCE(x."SoCT",'')), upper(?1)) > 0 OR x."SoHDDT" = ?1 OR instr(upper(COALESCE(x."TenKH",'')), upper(?1)) > 0
        OR x."MaKH" IN (SELECT value FROM json_each(?2)) OR c."MaHH" IN (SELECT value FROM json_each(?3))
      ORDER BY x."Ngay" DESC, c."ID" DESC LIMIT 101`).bind(q, JSON.stringify(maKH), JSON.stringify(maHH)),
    env.DB.prepare(`SELECT s."ThietBi" ten, s."BaoHanhNgay" soNgay, COALESCE(NULLIF(s."NgayHoanThanh",''), s."Ngay") ngay, s."SoCT" soCT, s."IDPhieu" id, s."TenKH" tenKH, s."SDT" sdt
      FROM "SuaChua" s WHERE s."TrangThai" IN ('HoanThanh','DaGiaoTra') AND (instr(upper(COALESCE(s."ThietBi",'')), upper(?1)) > 0 OR instr(upper(COALESCE(s."SoCT",'')), upper(?1)) > 0
        OR instr(upper(COALESCE(s."TenKH",'')), upper(?1)) > 0 OR s."MaKH" IN (SELECT value FROM json_each(?2)) OR (?3 <> '' AND instr(replace(COALESCE(s."SDT",''),' ',''), ?3) > 0))
      ORDER BY ngay DESC LIMIT 101`).bind(q, JSON.stringify(maKH), so.length >= 4 ? so : '')
  ]);
  const nay = homNayVN();
  const banRa = ban.results.slice(0, 100).map(r => {
    const x = chuanHoaDong(r), tuDanhMuc = r.thang === null, thang = tuDanhMuc ? r.thangDM : r.thang;
    const het = Number(thang) > 0 ? congThang(r.ngay, Number(thang)) : '';
    delete x.thangDM;
    return { ...x, thang: thang === null ? '' : Number(thang), tuDanhMuc, hetHan: het, conHan: !!het && het >= nay };
  });
  const suaRa = sua.results.slice(0, 100).map(r => {
    const het = Number(r.soNgay) > 0 ? new Date(Date.parse(String(r.ngay).slice(0, 10) + 'T00:00:00Z') + Number(r.soNgay) * 86400e3).toISOString().slice(0, 10) : '';
    return { ...chuanHoaDong(r), hetHan: het, conHan: !!het && het >= nay };
  });
  return { ban: banRa, sua: suaRa, conNua: ban.results.length > 100 || sua.results.length > 100 };
}

async function timPhieuTheoSoCT(env, noiDung, soTien) {
  const so = duyNhat([...noiDung.toUpperCase().matchAll(/(XB|SC|GC)[\s.\-_]*(\d{2})[\s.\-_]*(\d{4,6})(?!\d)/g)].map(m => `${m[1]}${m[2]}-${m[3]}`));
  if (so.length !== 1) return null;
  const ds = await allRaw(env, `SELECT 'XuatBan' bang, "IDPhieu" id, COALESCE("TongTien",0) - COALESCE("TienTraLai",0) - COALESCE("DaThu",0) con FROM "XuatBan" WHERE "SoCT" IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT 'SuaChua', "IDPhieu", COALESCE("TongTien",0) - COALESCE("DaThu",0) FROM "SuaChua" WHERE "SoCT" IN (SELECT value FROM json_each(?1)) AND COALESCE("TrangThai",'') <> 'Huy'
    UNION ALL SELECT 'GiaCong', "IDPhieu", COALESCE("ChiPhiGiaCong",0) - COALESCE("DaThu",0) FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach' AND "SoCT" IN (SELECT value FROM json_each(?1))`, JSON.stringify(so));
  return ds.length === 1 && soTien <= Number(ds[0].con) + 1 ? { bang: ds[0].bang, idPhieu: ds[0].id } : null;
}

// Webhook SePay gọi THẲNG vào Worker (không cần Worker trung gian như bản GAS). Xác thực bằng mã bí mật
// gắn cuối URL (?secret=...) như cũ, hoặc header "Authorization: Apikey <mã>" theo chuẩn SePay.
async function xuLyWebhookSePay(env, request, url, body) {
  const cfg = await docConfig(env);
  const secret = cfg.SePayWebhookSecret || '';
  const auth = request.headers.get('Authorization') || '';
  const gui = url.searchParams.get('secret') || auth.replace(/^Apikey\s+/i, '').trim();
  if (!secret || !gui || !soSanhDeu(gui, secret)) return { status: 401, body: { success: false, error: 'SAI_MA_BI_MAT_WEBHOOK' } };
  if (body.transferType !== 'in') return { status: 200, body: { success: true, ghiChu: 'Bỏ qua vì đây là giao dịch tiền ra, không phải tiền vào.' } };
  const noiDung = String(body.content || body.description || '');
  const soTien = Number(body.transferAmount) || 0;
  if (soTien <= 0) return { status: 200, body: { success: true, ghiChu: 'Số tiền không hợp lệ, bỏ qua.' } };
  const maGD = String(body.id != null ? body.id : (body.referenceCode || '')).trim();
  const noiDungChuan = noiDung.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const nguon = [
    { bang: 'XuatBan', sql: `SELECT "IDPhieu" FROM "XuatBan" WHERE instr(?1, upper("IDPhieu")) > 0 LIMIT 1` },
    { bang: 'SuaChua', sql: `SELECT "IDPhieu" FROM "SuaChua" WHERE instr(?1, upper("IDPhieu")) > 0 AND COALESCE("TrangThai",'') <> 'Huy' LIMIT 1` },
    { bang: 'GiaCong', sql: `SELECT "IDPhieu" FROM "GiaCong" WHERE "Loai" = 'NhanGiaCongChoKhach' AND instr(?1, upper("IDPhieu")) > 0 LIMIT 1` }
  ];
  let khop = null;
  if (noiDungChuan) {
    const kq = await env.DB.batch(nguon.map(n => env.DB.prepare(n.sql).bind(noiDungChuan)));
    for (let i = 0; i < nguon.length; i++) if (kq[i].results.length) { khop = { bang: nguon[i].bang, idPhieu: kq[i].results[0].IDPhieu }; break; }
  }
  if (!khop) khop = await timPhieuTheoSoCT(env, noiDung, soTien);
  const lenhGD = maGD ? lenhThem(env.DB, 'SePayGiaoDich', [{
    MaGiaoDich: maGD, ThoiGian: body.transactionDate || '', SoTien: soTien, NoiDung: noiDung,
    IDPhieu: khop ? khop.idPhieu : '', KetQua: khop ? 'KHOP' : 'CHUA_KHOP', Timestamp: bayGio()
  }]) : [];
  try {
    if (khop) {
      await capNhatThanhToan(env, khop.bang, 'DaThu', khop.idPhieu, soTien, 'ChuyenKhoan', 'SePayWebhook',
        { lenhThemVao: [...lenhGD, lenhNhatKy(env, 'SePayWebhook', 'sepayKhopTuDong', `${khop.bang}:${khop.idPhieu} +${soTien}`)] });
      return { status: 200, body: { success: true, ketQua: { khop: true, idPhieu: khop.idPhieu, sheet: khop.bang } } };
    }
    const quy = banGhiSoQuy('Thu', 'ThuKhac', soTien, 'ChuyenKhoan', 'TuDo', `${DAU_CHUA_KHOP} ${noiDung}`, 'SePayWebhook');
    await env.DB.batch([...lenhGD, ...lenhThem(env.DB, 'SoQuy', [quy]), ...lenhDanhSo(env, 'SoQuy', [quy])]);
    return { status: 200, body: { success: true, ketQua: { khop: false, ghiChu: 'Không tìm thấy mã phiếu trong nội dung chuyển khoản — đã ghi tạm vào Sổ quỹ để đối chiếu thủ công.' } } };
  } catch (e) {
    // Trùng mã giao dịch -> cả giao dịch bị huỷ (không cộng tiền lần 2), trả thành công để SePay thôi gửi lại.
    if (/UNIQUE/i.test(String(e.message)) && maGD) return { status: 200, body: { success: true, ghiChu: 'Giao dịch đã được xử lý trước đó, bỏ qua (chống ghi trùng).' } };
    throw e;
  }
}

// ================== XUẤT EXCEL (thay cho việc mở Google Sheet xem) ==================
const BANG_XUAT = ['Config', 'NguoiDung', 'HangHoa', 'NhaCungCap', 'KhachHang', 'NhapKho', 'NhapKhoCT', 'XuatBan', 'XuatBanCT',
  'SuaChua', 'SuaChuaCT', 'GiaCong', 'GiaCongCT', 'SoQuy', 'NhatKyHoatDong', 'DieuChinhKho', 'SePayGiaoDich',
  'BaoGia', 'BaoGiaCT', 'KiemKe', 'KiemKeCT', 'TraHang', 'TraHangCT', 'KhoaSo', 'CanTru'];
async function exportTable(env, bang, offset) {
  if (!BANG_XUAT.includes(bang)) throw loi('BANG_KHONG_HOP_LE');
  const def = SCHEMA[bang];
  let cols = [...(def.auto ? [def.auto] : []), ...Object.keys(def.cols)];
  if (bang === 'NguoiDung') cols = cols.filter(c => !['MatKhauHash', 'SoLanSai', 'KhoaDenLuc'].includes(c));
  const gioiHan = 1000, tu = Math.max(0, Number(offset) || 0);
  const rows = await all(env, `SELECT ${cols.map(c => `"${c}"`).join(',')} FROM "${bang}" ORDER BY rowid LIMIT ?1 OFFSET ?2`, gioiHan + 1, tu);
  return { cols, rows: rows.slice(0, gioiHan), conTiep: rows.length > gioiHan };
}

// ================== CHUYỂN DỮ LIỆU TỪ GOOGLE SHEET (chỉ bật khi có biến bí mật MIGRATE_KEY) ==================
const BANG_CHUYEN = ['Config', 'NguoiDung', 'HangHoa', 'NhaCungCap', 'KhachHang', 'NhapKho', 'NhapKhoCT', 'XuatBan', 'XuatBanCT',
  'SuaChua', 'SuaChuaCT', 'GiaCong', 'GiaCongCT', 'SoQuy', 'NhatKyHoatDong'];
const BANG_DU_LIEU = [...BANG_CHUYEN, 'DieuChinhKho', 'SePayGiaoDich', 'Phien', 'BaoGia', 'BaoGiaCT', 'KiemKe', 'KiemKeCT', 'TraHang', 'TraHangCT', 'KhoaSo', 'CanTru', 'GuiMotLan'];

async function xuLyChuyenDuLieu(env, action, p) {
  const khoa = env.MIGRATE_KEY || '';
  if (khoa.length < 12) throw loi('CHUC_NANG_CHUYEN_DU_LIEU_DANG_TAT: chưa đặt biến bí mật MIGRATE_KEY (tối thiểu 12 ký tự) cho Worker');
  if (typeof p.key !== 'string' || !soSanhDeu(p.key, khoa)) throw loi('SAI_MA_CHUYEN_DU_LIEU');
  const db = env.DB;
  switch (action) {
    case 'migrate.initSchema': {
      await db.batch(schemaStatements().map(s => db.prepare(s)));
      return { ok: true, soLenh: schemaStatements().length };
    }
    case 'migrate.status': {
      const kq = await db.batch(BANG_DU_LIEU.map(b => db.prepare(`SELECT COUNT(*) n FROM "${b}"`)));
      const dem = {}; BANG_DU_LIEU.forEach((b, i) => { dem[b] = Number(kq[i].results[0].n) || 0; });
      return { dem };
    }
    case 'migrate.reset': {
      if (p.xacNhan !== 'XOA_HET') throw loi('THIEU_XAC_NHAN');
      await db.batch(BANG_DU_LIEU.map(b => db.prepare(`DELETE FROM "${b}"`)));
      return { ok: true };
    }
    case 'migrate.insert': {
      const bang = p.table;
      if (!BANG_CHUYEN.includes(bang)) throw loi('BANG_KHONG_HOP_LE');
      const rows = Array.isArray(p.rows) ? p.rows : [];
      if (!rows.length) return { inserted: 0 };
      const cols = colsOf(bang);
      const lenh = lenhThem(db, bang, rows, cols);
      if (lenh.length > 40) throw loi('LO_QUA_LON');
      await db.batch(lenh);
      return { inserted: rows.length };
    }
    case 'migrate.finalize': {
      // Tính lại tồn kho + giá vốn TỪ SỔ cho 1 lô mặt hàng, sau khi đã chèn thêm các dòng điều chỉnh
      // (chỉ những mặt hàng anh chọn "giữ số tồn trên Sheet").
      const maHHs = duyNhat(p.maHHs || []);
      if (maHHs.length > 300) throw loi('LO_QUA_LON');
      const dc = (p.dieuChinh || []).filter(d => d && d.MaHH && Number(d.SoLuongQuyDoi));
      const lenh = [];
      if (dc.length) lenh.push(...lenhThem(db, 'DieuChinhKho', dc.map(d => ({
        MaHH: d.MaHH, Ngay: p.ngay || homNayVN(), SoLuongQuyDoi: Number(d.SoLuongQuyDoi), DonGiaQuyDoi: d.DonGiaQuyDoi,
        LyDo: 'Điều chỉnh khi chuyển từ Google Sheet: giữ đúng số tồn đang có trên Sheet', NguoiTao: 'ChuyenDuLieu', Timestamp: bayGio()
      }))));
      if (maHHs.length) lenh.push(lenhTinhLaiTon(db, maHHs));
      if (lenh.length) await db.batch(lenh);
      await tinhLaiGiaVon(env, maHHs);
      return { hangHoa: await allRaw(env, `SELECT "MaHH","TonKho","GiaVonTB" FROM "HangHoa" WHERE "MaHH" IN (SELECT value FROM json_each(?1))`, JSON.stringify(maHHs)) };
    }
    case 'migrate.doiSoat': {
      const kq = await db.batch([
        ...BANG_CHUYEN.map(b => db.prepare(`SELECT COUNT(*) n FROM "${b}"`)),
        db.prepare(`SELECT (SELECT COALESCE(SUM(COALESCE("TongTien",0)-COALESCE("DaThu",0)),0) FROM "XuatBan")
                         + (SELECT COALESCE(SUM(COALESCE("TongTien",0)-COALESCE("DaThu",0)),0) FROM "SuaChua")
                         + (SELECT COALESCE(SUM(COALESCE("ChiPhiGiaCong",0)-COALESCE("DaThu",0)),0) FROM "GiaCong" WHERE "Loai"='NhanGiaCongChoKhach') v`),
        db.prepare(`SELECT (SELECT COALESCE(SUM(COALESCE("TongTien",0)-COALESCE("DaTra",0)),0) FROM "NhapKho")
                         + (SELECT COALESCE(SUM(COALESCE("ChiPhiGiaCong",0)-COALESCE("DaTra",0)),0) FROM "GiaCong" WHERE "Loai"='ThueNgoaiGiaCong') v`),
        db.prepare(`SELECT COALESCE(SUM(${TRUOC_THUE}),0) v FROM "XuatBan"`),
        db.prepare(`SELECT COALESCE(SUM(${TRUOC_THUE}),0) v FROM "NhapKho"`),
        db.prepare(`SELECT "MaHH","TonKho" FROM "HangHoa" WHERE "Loai"='HangHoa'`)
      ]);
      const dem = {}; BANG_CHUYEN.forEach((b, i) => { dem[b] = Number(kq[i].results[0].n) || 0; });
      const k = BANG_CHUYEN.length;
      const soDu = await getSoDuQuy(env);
      const ton = {}; kq[k + 4].results.forEach(r => { ton[r.MaHH] = Number(r.TonKho) || 0; });
      return {
        dem, congNoPhaiThu: Number(kq[k].results[0].v) || 0, congNoPhaiTra: Number(kq[k + 1].results[0].v) || 0,
        doanhThuXuatBan: Number(kq[k + 2].results[0].v) || 0, tongNhapKho: Number(kq[k + 3].results[0].v) || 0,
        soDuQuy: { TienMat: soDu.tienMat.soDu, ChuyenKhoan: soDu.chuyenKhoan.soDu, The: soDu.the.soDu }, ton
      };
    }
    case 'migrate.taoAdmin': {
      const co = await first(env, `SELECT COUNT(*) n FROM "NguoiDung"`);
      if (Number(co.n) > 0) throw loi('DA_CO_NGUOI_DUNG: chỉ tạo admin đầu tiên khi bảng NguoiDung còn trống');
      if (!p.matKhau || p.matKhau.length < 6) throw loi('Mật khẩu tối thiểu 6 ký tự');
      await db.batch(lenhThem(db, 'NguoiDung', [{ MaNV: 'NV001', HoTen: p.hoTen || 'Quản trị viên', TenDangNhap: p.tenDangNhap || 'admin',
        MatKhauHash: await bamMatKhau(p.matKhau), VaiTro: ROLES.ADMIN, TrangThai: 'Active', NgayTao: homNayVN(), SoLanSai: 0 }]));
      return { created: true };
    }
    default: throw loi('UNKNOWN_ACTION: ' + action);
  }
}

// ================== ROUTER ==================
function anThongTinNhayCam(params) {
  const o = { ...(params.data || params) };
  ['token', 'password', 'matKhauCu', 'matKhauMoi', 'MatKhauMoi', 'key'].forEach(k => delete o[k]);
  return JSON.stringify(o);
}

async function handleAction(env, params, origin) {
  const action = params.action;
  if (action === 'login') return handleLogin(env, params.tenDangNhap, params.password);

  const user = await getSessionUser(env, params.token);
  await kiemQuyen(env, user, params);
  const noiDungXoa = XOA_PHIEU[action] || XOA_DONG[action] ? await chupTruocKhiXoa(env, params) : '';

  let result;
  switch (action) {
    case 'logout': result = await handleLogout(env, params.token); break;
    case 'pingPhien': result = { ok: true, tenDangNhap: user.TenDangNhap }; break;
    case 'doiMatKhau': result = await doiMatKhau(env, user, params.matKhauCu, params.matKhauMoi); break;

    case 'getNguoiDungList': result = await getNguoiDungList(env); break;
    case 'saveNguoiDung': result = await saveNguoiDung(env, params.data); break;
    case 'deleteNguoiDung': result = await deleteNguoiDung(env, params.maNV); break;
    case 'khoaMoNguoiDung': result = await khoaMoNguoiDung(env, params.maNV, params.trangThai); break;

    case 'getDashboard': result = await getDashboard(env); break;
    case 'getInitData': {
      const [hangHoaList, khachHangList, nhaCungCapList, nhapKhoList, xuatBanList, suaChuaList, giaCongList, ngayKhoaSo, cauHinhCongNo] = await Promise.all([
        getHangHoaList(env), getKhachHangList(env), getNhaCungCapList(env),
        layDanhSachGanDay(env, 'NhapKho', 200), layDanhSachGanDay(env, 'XuatBan', 200),
        layDanhSachGanDay(env, 'SuaChua', 200), layDanhSachGanDay(env, 'GiaCong', 200), docNgayKhoa(env), getCauHinhCongNo(env)
      ]);
      result = { hangHoaList, khachHangList, nhaCungCapList, nhapKhoList, xuatBanList, suaChuaList, giaCongList, ngayKhoaSo, cauHinhCongNo };
      break;
    }
    case 'getHangHoaList': result = await getHangHoaList(env); break;
    case 'saveHangHoa': result = await saveHangHoa(env, params.data); break;
    case 'deleteHangHoa': result = await xoaDanhMucAnToan(env, 'HangHoa', 'MaHH', params.maHH); break;
    case 'getDongTheoDonVi': result = await getDongTheoDonVi(env, params.maHH); break;
    case 'apDungDonViDongCu': result = await apDungDonViDongCu(env, params.maHH, params.dong); break;
    case 'tinhLaiTonKho': { const r = await tinhLaiTonKho(env, params.maHH); delete r._giaMoi; result = r; break; }

    case 'getNhaCungCapList': result = await getNhaCungCapList(env); break;
    case 'saveNhaCungCap': result = await saveDoiTac(env, 'NhaCungCap', 'MaNCC', 'NCC', params.data); break;
    case 'deleteNhaCungCap': result = await xoaDanhMucAnToan(env, 'NhaCungCap', 'MaNCC', params.maNCC); break;
    case 'getKhachHangList': result = await getKhachHangList(env); break;
    case 'saveKhachHang': result = await saveDoiTac(env, 'KhachHang', 'MaKH', 'KH', params.data); break;
    case 'deleteKhachHang': result = await xoaDanhMucAnToan(env, 'KhachHang', 'MaKH', params.maKH); break;

    case 'getNhapKhoList': result = await layDanhSachGanDay(env, 'NhapKho', params.gioiHan); break;
    case 'getNhapKhoDetail': result = await getPhieuDetail(env, 'NhapKhoCT', params.idPhieu); break;
    case 'saveNhapKho': result = await luuPhieuNhap(env, params.data, user); break;
    case 'capNhatDaTraNCC': result = await capNhatThanhToan(env, 'NhapKho', 'DaTra', params.idPhieu, params.soTien, params.phuongThuc, user.TenDangNhap, params); break;
    case 'xoaPhieuNhap': result = await xoaPhieu(env, 'NhapKho', params.idPhieu, params.choPhepTonKhoAm); break;

    case 'getXuatBanList': result = await layDanhSachGanDay(env, 'XuatBan', params.gioiHan); break;
    case 'getXuatBanDetail': result = await getPhieuDetail(env, 'XuatBanCT', params.idPhieu); break;
    case 'saveXuatBan': result = await luuPhieuXuat(env, params.data, user); break;
    case 'suaPhieuXuat': result = await suaPhieuXuat(env, params.idPhieu, params.data); break;
    case 'suaPhieuNhap': result = await suaPhieuNhap(env, params.idPhieu, params.data); break;
    case 'traBaoHanh': result = await traBaoHanh(env, params.tuKhoa); break;
    case 'capNhatHoaDonXuatBan': result = await capNhatHoaDon(env, 'XuatBan', params.idPhieu, params.soHDDT, params.kyHieuHD, user); break;
    case 'capNhatDaThuKH': result = await capNhatThanhToan(env, 'XuatBan', 'DaThu', params.idPhieu, params.soTien, params.phuongThuc, user.TenDangNhap, params); break;
    case 'xoaPhieuXuat': result = await xoaPhieu(env, 'XuatBan', params.idPhieu); break;

    case 'getSuaChuaList': result = await layDanhSachGanDay(env, 'SuaChua', params.gioiHan); break;
    case 'getSuaChuaDetail': result = await getPhieuDetail(env, 'SuaChuaCT', params.idPhieu); break;
    case 'saveSuaChua': result = await luuPhieuSuaChua(env, params.data, user); break;
    case 'suaPhieuSuaChua': result = await suaPhieuSuaChua(env, params.idPhieu, params.data); break;
    case 'capNhatTrangThaiSuaChua': result = await capNhatTrangThaiSC(env, params.idPhieu, params.trangThai, params.ngayHoanThanh); break;
    case 'capNhatHoaDonSuaChua': result = await capNhatHoaDon(env, 'SuaChua', params.idPhieu, params.soHDDT, params.kyHieuHD, user); break;
    case 'capNhatDaThuSuaChua': result = await capNhatThanhToan(env, 'SuaChua', 'DaThu', params.idPhieu, params.soTien, params.phuongThuc, user.TenDangNhap, params); break;
    case 'xoaPhieuSuaChua': result = await xoaPhieu(env, 'SuaChua', params.idPhieu); break;

    case 'getGiaCongList': result = await layDanhSachGanDay(env, 'GiaCong', params.gioiHan); break;
    case 'getGiaCongDetail': result = await getPhieuDetail(env, 'GiaCongCT', params.idPhieu); break;
    case 'saveGiaCong': result = await luuPhieuGiaCong(env, params.data, user); break;
    case 'suaPhieuGiaCong': result = await suaPhieuGiaCong(env, params.idPhieu, params.data); break;
    case 'capNhatTrangThaiGiaCong': result = await capNhatTrangThai(env, 'GiaCong', params.idPhieu, params.trangThai, params.ngayHoanThanh); break;
    case 'capNhatHoaDonGiaCong': result = await capNhatHoaDon(env, 'GiaCong', params.idPhieu, params.soHDDT, params.kyHieuHD, user); break;
    case 'capNhatThanhToanGiaCong': result = await capNhatThanhToan(env, 'GiaCong', params.loaiTien, params.idPhieu, params.soTien, params.phuongThuc, user.TenDangNhap, params); break;
    case 'xoaPhieuGiaCong': result = await xoaPhieu(env, 'GiaCong', params.idPhieu); break;

    case 'bulkCapNhatHoaDon': result = await bulkCapNhatHoaDon(env, params.items); break;
    case 'importLichSuTuBangKe': result = await importLichSuTuBangKe(env, params.items, user); break;
    case 'importChiTietBKMVBR': result = await importChiTietBKMVBR(env, params.invoices, user); break;

    case 'getBaoCaoDoanhThu': result = await getBaoCaoDoanhThu(env, params.tuNgay, params.denNgay); break;
    case 'getSoSanhThangHienTai': result = await getSoSanhThangHienTai(env); break;
    case 'getBaoCaoTonKho': result = await all(env, `SELECT * FROM "HangHoa" WHERE "Loai" = 'HangHoa' ORDER BY rowid`); break;
    case 'getCongNo': result = await getCongNo(env); break;
    case 'getCongNoTheoDoiTac': result = await getCongNoTheoDoiTac(env); break;
    case 'getNhatKy': result = await all(env, `SELECT "Timestamp","NguoiDung","HanhDong","ChiTiet" FROM "NhatKyHoatDong" ORDER BY "Timestamp" DESC, "ID" DESC LIMIT 200`); break;

    case 'getSoQuyList': result = await getSoQuyList(env, params.tuNgay, params.denNgay, params.loai, params.phuongThuc); break;
    case 'saveThuChi': result = await saveThuChiTuDo(env, params.data, user); break;
    case 'xoaThuChi': result = await xoaThuChiTuDo(env, params.idPhieu); break;
    case 'huyThanhToan': result = await huyThanhToan(env, params.idPhieu, user); break;
    case 'getSoQuyKy': result = await getSoQuyKy(env, params.tuNgay, params.denNgay, params.phuongThuc); break;
    case 'getDoiTuongCongNo': result = await getDoiTuongCongNo(env, params.loaiDT); break;
    case 'getDoiChieuCongNo': result = await getDoiChieuCongNo(env, params.loaiDT, params.khoa, params.tuNgay, params.denNgay); break;
    case 'getNhapXuatTon': result = await getNhapXuatTon(env, params.tuNgay, params.denNgay); break;
    case 'getTheKho': result = await getTheKho(env, params.maHH, params.tuNgay, params.denNgay); break;
    case 'getSoDuQuy': result = await getSoDuQuy(env); break;
    case 'capNhatSoDuDauKy': result = await capNhatSoDuDauKy(env, params.data); break;

    case 'getCauHinhThanhToan': result = await getCauHinhThanhToan(env, origin); break;
    case 'capNhatCauHinhThanhToan': result = await capNhatCauHinhThanhToan(env, params.data); break;
    case 'getThongTinNganHang': result = await getThongTinNganHangCoBan(env); break;

    case 'exportTable': result = await exportTable(env, params.table, params.offset); break;

    case 'getThongTinCongTy': result = await getThongTinCongTy(env); break;
    case 'capNhatThongTinCongTy': result = await capNhatThongTinCongTy(env, params.data); break;

    case 'getBaoGiaList': result = await getBaoGiaList(env, params.gioiHan); break;
    case 'getBaoGiaDetail': result = await getPhieuDetail(env, 'BaoGiaCT', params.idPhieu); break;
    case 'saveBaoGia': result = await saveBaoGia(env, params.data, user); break;
    case 'capNhatTrangThaiBaoGia': result = await capNhatTrangThaiBaoGia(env, params.idPhieu, params.trangThai); break;
    case 'xoaBaoGia': result = await xoaBaoGia(env, params.idPhieu); break;

    case 'getKiemKeList': result = await getKiemKeList(env); break;
    case 'getKiemKeDetail': result = await getKiemKeDetail(env, params.idPhieu); break;
    case 'saveKiemKe': result = await saveKiemKe(env, params.data, user); break;
    case 'xoaKiemKe': result = await xoaKiemKe(env, params.idPhieu); break;

    case 'getTraHangList': result = await getTraHangList(env, params.gioiHan); break;
    case 'getTraHangDetail': result = await getPhieuDetail(env, 'TraHangCT', params.idPhieu); break;
    case 'timPhieuDeTra': result = await timPhieuDeTra(env, params.loai, params.tuKhoa); break;
    case 'getPhieuDeTra': result = await getPhieuDeTra(env, params.loai, params.idPhieu); break;
    case 'saveTraHang': result = await saveTraHang(env, params.data, user); break;
    case 'xoaTraHang': result = await xoaTraHang(env, params.idPhieu); break;
    case 'capNhatHoaDonTraHang': result = await capNhatHoaDonTraHang(env, params.idPhieu, params.soHD, params.kyHieuHD); break;
    case 'hoanTienTraHang': result = await hoanTienTraHang(env, params.loai, params.idPhieu, params.soTien, params.phuongThuc, user, params.ngay); break;

    case 'getThongTinNo': result = await getThongTinNo(env, params.loaiDT, params.khoa); break;
    case 'getTuoiNo': result = await getTuoiNo(env, params.loaiDT); break;
    case 'saveThanhToan': result = await saveThanhToan(env, params.data, user); break;
    case 'getLichSuThanhToan': result = await getLichSuThanhToan(env, params.bang, params.idPhieu); break;
    case 'chuyenDuVaoUngTruoc': result = await chuyenDuVaoUngTruoc(env, params.loai, params.idPhieu, user, params.khoaGui); break;
    case 'hoanUngTruoc': result = await hoanUngTruoc(env, params.data, user); break;
    case 'huyCanTru': result = await huyCanTru(env, params.id); break;
    case 'capNhatHanThanhToan': result = await capNhatHanThanhToan(env, params.bang, params.idPhieu, params.han); break;
    case 'getCauHinhCongNo': result = await getCauHinhCongNo(env); break;
    case 'capNhatCauHinhCongNo': result = await capNhatCauHinhCongNo(env, params.data); break;

    case 'getKhoaSo': result = await getKhoaSo(env); break;
    case 'soatKhoaSo': result = await soatKhoaSo(env, params.ngay); break;
    case 'khoaSo': result = await khoaSo(env, params.ngay, user); break;
    case 'moKhoaSo': result = await moKhoaSo(env, params.ngay, params.lyDo, user); break;
    case 'kiemLaiKyKhoa': result = await kiemLaiKyKhoa(env); break;

    default: throw loi('UNKNOWN_ACTION: ' + action + ' (có thể Worker đang chạy bản cũ — kiểm tra lại lần deploy gần nhất)');
  }

  if (WRITE_ACTIONS.has(action)) {
    try { await lenhNhatKy(env, user.TenDangNhap, action, noiDungXoa || anThongTinNhayCam(params), noiDungXoa ? 20000 : 300).run(); } catch (e) { /* không chặn luồng chính nếu lỗi ghi nhật ký */ }
  }
  return { success: true, data: locTheoVaiTro(user, action, result) };
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const cho = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' };
  if (!cho.length) h['Access-Control-Allow-Origin'] = '*';
  else if (origin && cho.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
function traJson(obj, status, cors) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors } });
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === 'GET') return traJson({ ok: true, app: 'phuonglinh-erp-api', time: bayGio() }, 200, cors);
    if (request.method !== 'POST') return traJson({ success: false, error: 'METHOD_NOT_ALLOWED' }, 405, cors);

    let params;
    try { params = JSON.parse(await request.text()); } catch (e) { return traJson({ success: false, error: 'INVALID_PAYLOAD' }, 400, cors); }
    if (!params || typeof params !== 'object') return traJson({ success: false, error: 'INVALID_PAYLOAD' }, 400, cors);

    try {
      // Webhook SePay: đường dẫn riêng /webhook/sepay, hoặc (tương thích bản GAS) POST vào gốc với payload không có "action"
      if (url.pathname === '/webhook/sepay' || (params.action === undefined && params.transferAmount !== undefined)) {
        const r = await xuLyWebhookSePay(env, request, url, params);
        return traJson(r.body, r.status, cors);
      }
      // Bổ sung bảng/cột mới cho CSDL đang chạy (1 lần mỗi lần Worker khởi động) trước khi xử lý lệnh.
      // Bỏ qua lúc khởi tạo cấu trúc lần đầu (migrate.initSchema tự tạo đủ).
      if (params.action !== 'migrate.initSchema') await damBaoCauTruc(env);
      if (typeof params.action === 'string' && params.action.startsWith('migrate.')) {
        return traJson({ success: true, data: await xuLyChuyenDuLieu(env, params.action, params) }, 200, cors);
      }
      return traJson(await handleAction(env, params, url.origin), 200, cors);
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (!(err instanceof LoiNghiepVu)) console.error('[phuonglinh-erp]', params.action, msg);
      if (/no such table/i.test(msg)) return traJson({ success: false, error: 'CHUA_KHOI_TAO_CSDL: chưa tạo bảng dữ liệu — mở migrate.html, bấm "Kiểm tra & khởi tạo cấu trúc"' }, 200, cors);
      return traJson({ success: false, error: msg }, 200, cors);
    }
  }
};

// Dùng cho bộ test và công cụ sinh schema.sql (không ảnh hưởng Worker khi chạy thật)
export const _test = { SCHEMA, schemaStatements, lapDongCT, tinhTienThue, chuanHoaMST, kiemMatKhau, bamMatKhau, THONG_TIN_CONG_TY_MAC_DINH };
