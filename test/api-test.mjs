// Kiểm thử API trên Worker thật (wrangler dev + D1 cục bộ). Chạy: bash test/dev.sh start && node test/api-test.mjs
import { createHash } from 'node:crypto';
const API = process.env.API || 'http://localhost:8787';
const KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0;
const ok = (dk, ten, chiTiet) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, chiTiet !== undefined ? JSON.stringify(chiTiet).slice(0, 400) : ''); } };
const gan = (a, b, e = 1e-6) => Math.abs(Number(a) - Number(b)) <= e;
async function goi(body, path = '/') {
  const r = await fetch(API + path, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } });
  return r.json();
}
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
let TOKEN = '';
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
async function apiLoi(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); return r.success ? null : r.error; }
const sha256b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
// Phiếu đã xuất hoá đơn hoặc đã thu/chi thì không xoá thẳng được: bỏ số hoá đơn, huỷ các khoản rồi mới xoá.
const HD_CUA = { xoaPhieuXuat: ['XuatBan', 'capNhatHoaDonXuatBan'], xoaPhieuSuaChua: ['SuaChua', 'capNhatHoaDonSuaChua'], xoaPhieuGiaCong: ['GiaCong', 'capNhatHoaDonGiaCong'], xoaPhieuNhap: ['NhapKho', null] };
async function donVaXoa(action, idPhieu) {
  const [bang, actHD] = HD_CUA[action];
  if (actHD) await api(actHD, { idPhieu, soHDDT: '', kyHieuHD: '' });
  for (const q of (await api('getSoQuyList', {})).filter(r => r.NguonGoc === `${bang}:${idPhieu}`)) await api('huyThanhToan', { idPhieu: q.IDPhieu });
  return api(action, { idPhieu });
}

console.log('1. Khởi tạo & chuyển dữ liệu tối thiểu');
ok((await mig('migrate.initSchema')).success, 'initSchema');
ok((await mig('migrate.initSchema')).success, 'initSchema chạy lại lần 2 không lỗi (IF NOT EXISTS)');
ok((await goi({ action: 'migrate.status', key: 'sai-khoa-123456' })).error === 'SAI_MA_CHUYEN_DU_LIEU', 'sai MIGRATE_KEY bị chặn');
await mig('migrate.insert', { table: 'Config', rows: [
  { Key: 'CompanyName', Value: 'CÔNG TY TNHH DỊCH VỤ CÔNG NGHỆ PHƯƠNG LINH' }, { Key: 'SePayWebhookSecret', Value: 'bi-mat-sepay-abc' },
  { Key: 'SoDuTienMatDauKy', Value: 1000000 }, { Key: 'BankBin', Value: '970426' }] });
// Mật khẩu kiểu cũ của Code.gs: base64(SHA-256) không salt
const r1 = await mig('migrate.insert', { table: 'NguoiDung', rows: [
  { MaNV: 'NV001', HoTen: 'Vũ Mạnh Hưng', TenDangNhap: 'admin', MatKhauHash: sha256b64('phuonglinh2026'), VaiTro: 'Admin', TrangThai: 'Active', NgayTao: '2026-01-01' },
  { MaNV: 'NV002', HoTen: 'Nhân viên BH', TenDangNhap: 'banhang', MatKhauHash: sha256b64('matkhau1'), VaiTro: 'BanHang', TrangThai: 'Active', NgayTao: '2026-01-01' }] });
ok(r1.success && r1.data.inserted === 2, 'chèn NguoiDung', r1);
await mig('migrate.insert', { table: 'HangHoa', rows: [
  { MaHH: 'CAP', TenHH: 'Dây cáp mạng Cat5E', Loai: 'HangHoa', DVT: 'Mét', GiaVonTB: 0, GiaBan: 10000, TonKho: 0, TonKhoToiThieu: 20, DVTNhap: 'Cuộn', HeSoQuyDoi: 300 },
  { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', Loai: 'HangHoa', DVT: 'Cái', GiaVonTB: 0, GiaBan: 150000, TonKho: 0, TonKhoToiThieu: 1 },
  { MaHH: 'DV1', TenHH: 'Công cài đặt', Loai: 'DichVu', DVT: 'lần', GiaBan: 200000 }] });
await mig('migrate.insert', { table: 'KhachHang', rows: [{ MaKH: 'KH1', TenKH: 'Trạm Y tế Linh Xuân', MST: '0312345678', SDT: '0909123456' }] });
await mig('migrate.insert', { table: 'NhaCungCap', rows: [{ MaNCC: 'NCC1', TenNCC: 'Công ty Ngôi Sao Lớn', MST: '0301234567' }] });
const st = await mig('migrate.status');
ok(st.data.dem.HangHoa === 3 && st.data.dem.NguoiDung === 2, 'đếm dữ liệu sau chèn', st.data.dem);
const mstKH = (await mig('migrate.status'));

console.log('2. Đăng nhập (mật khẩu kiểu cũ -> tự nâng cấp PBKDF2), đơn phiên, khoá khi sai nhiều');
let lg = await goi({ action: 'login', tenDangNhap: 'admin', password: 'sai' });
ok(!lg.success && lg.error === 'SAI_MAT_KHAU', 'sai mật khẩu', lg);
lg = await goi({ action: 'login', tenDangNhap: 'khongco', password: 'x' });
ok(!lg.success && lg.error === 'SAI_TAI_KHOAN', 'sai tài khoản');
lg = await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' });
ok(lg.success && lg.token && lg.user.vaiTro === 'Admin' && lg.companyName.includes('PHƯƠNG LINH'), 'đăng nhập bằng mật khẩu băm kiểu cũ của GAS', lg);
const token1 = lg.token;
lg = await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' });
ok(lg.success, 'đăng nhập lại lần 2 (sau khi hash đã nâng cấp PBKDF2)');
TOKEN = token1;
ok(await apiLoi('pingPhien') === 'AUTH_FAILED', 'phiên cũ bị đá ra khi đăng nhập nơi khác (đơn phiên)');
TOKEN = lg.token;
ok((await api('pingPhien')).ok, 'phiên mới hoạt động');
for (let i = 0; i < 5; i++) lg = await goi({ action: 'login', tenDangNhap: 'banhang', password: 'sai' + i });
ok(lg.error === 'TAM_KHOA_DO_SAI_NHIEU_LAN', 'sai 5 lần -> tạm khoá', lg);
lg = await goi({ action: 'login', tenDangNhap: 'banhang', password: 'matkhau1' });
ok(lg.error === 'TAM_KHOA_DO_SAI_NHIEU_LAN', 'đang tạm khoá thì mật khẩu đúng cũng bị chặn', lg);

console.log('3. Nhập kho theo CUỘN -> tồn quy đổi ra MÉT, giá vốn/mét');
const nk = await api('saveNhapKho', { data: { Ngay: '2026-09-01', MaNCC: 'NCC1', TenNCC: 'Công ty Ngôi Sao Lớn', SoHDMuaVao: '00123', items: [
  { MaHH: 'CAP', TenHH: 'Dây cáp mạng Cat5E', SoLuong: 1, DonGia: 1500000, ThueSuat: '8', DonViDaChon: 'nhap', DVT: 'Cuộn' },
  { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', SoLuong: 10, DonGia: 100000, ThueSuat: '10', DonViDaChon: 'goc', DVT: 'Cái' }] } });
ok(nk.tongTienTruocThue === 2500000 && nk.tongTienThue === 120000 + 100000 && nk.tongTien === 2720000, 'tổng tiền/thuế phiếu nhập', nk);
ok(nk.tonKhoCapNhat.CAP.TonKho === 300 && nk.tonKhoCapNhat.CAP.GiaVonTB === 5000, '1 Cuộn -> tồn 300 Mét, giá vốn 5.000đ/Mét', nk.tonKhoCapNhat);
ok(nk.tonKhoCapNhat.CHUOT.TonKho === 10 && nk.tonKhoCapNhat.CHUOT.GiaVonTB === 100000, 'chuột tồn 10, giá vốn 100.000', nk.tonKhoCapNhat);
ok(nk.phieu.IDPhieu.startsWith('NK') && nk.phieu.DaTra === 0 && nk.phieu.SoHDMuaVao === '00123', 'phiếu trả về giữ số 0 đầu số HĐ');
const ctNk = await api('getNhapKhoDetail', { idPhieu: nk.idPhieu });
ok(ctNk.items.length === 2 && ctNk.items[0].HeSoQuyDoi === 300 && ctNk.items[0].SoLuongQuyDoi === 300 && ctNk.items[0].ThueSuat === '8', 'chi tiết lưu hệ số 300 + SL quy đổi, thuế suất dạng chữ "8"', ctNk.items[0]);

console.log('4. Xuất bán theo MÉT, chặn bán quá tồn, giá vốn chụp đúng');
let e = await apiLoi('saveXuatBan', { data: { Ngay: '2026-09-02', items: [{ MaHH: 'CAP', SoLuong: 1, DonGia: 3000000, ThueSuat: '8', DonViDaChon: 'nhap', DVT: 'Cuộn' }, { MaHH: 'CAP', SoLuong: 10, DonGia: 10000, ThueSuat: '8', DonViDaChon: 'goc', DVT: 'Mét' }] } });
ok(e && e.startsWith('KHONG_DU_TON_KHO'), '1 Cuộn + 10 Mét trên 2 dòng (310 > 300) bị chặn (bản GAS kiểm từng dòng nên lọt)', e);
const xb = await api('saveXuatBan', { data: { Ngay: '2026-09-02', MaKH: 'KH1', TenKH: 'Trạm Y tế Linh Xuân', MSTKhachHang: '0312345678', items: [
  { MaHH: 'CAP', TenHH: 'Dây cáp mạng Cat5E', SoLuong: 50, DonGia: 10000, ThueSuat: '8', DonViDaChon: 'goc', DVT: 'Mét' },
  { MaHH: 'CHUOT', SoLuong: 2, DonGia: 150000, ThueSuat: '10', DVT: 'Cái' },
  { MaHH: 'DV1', SoLuong: 1, DonGia: 200000, ThueSuat: 'KCT', DVT: 'lần' }] } });
ok(xb.tongTienTruocThue === 1000000 && xb.tongTienThue === 40000 + 30000 && xb.tongTien === 1070000, 'tổng phiếu xuất (dịch vụ KCT thuế 0)', xb);
ok(xb.tonKhoCapNhat.CAP.TonKho === 250 && xb.tonKhoCapNhat.CHUOT.TonKho === 8 && !xb.tonKhoCapNhat.DV1, 'tồn sau bán: cáp 250, chuột 8, dịch vụ không có tồn', xb.tonKhoCapNhat);
ok(xb.phieu.TrangThaiHD === 'ChuaXuat' && xb.phieu.MSTKhachHang === '0312345678', 'trạng thái HĐ + MST giữ số 0 đầu');
const xb2 = await api('saveXuatBan', { data: { Ngay: '2026-09-03', items: [{ MaHH: 'CAP', SoLuong: 0.5, DonGia: 2800000, ThueSuat: '8', DonViDaChon: 'nhap', DVT: 'Cuộn' }] } });
ok(xb2.tonKhoCapNhat.CAP.TonKho === 100, 'bán 0,5 Cuộn = 150 Mét -> còn 100', xb2.tonKhoCapNhat);

console.log('5. Báo cáo: giá vốn dùng số lượng quy đổi (sửa lỗi GAS)');
const bc = await api('getBaoCaoDoanhThu', { tuNgay: '2026-09-01', denNgay: '2026-09-30' });
// GAS cũ: 0,5 Cuộn x 5.000 = 2.500đ (sai). Đúng: 150 Mét x 5.000 = 750.000đ
const giaVonDung = 50 * 5000 + 2 * 100000 + 150 * 5000;
ok(gan(bc.giaVonBanHang, giaVonDung), `giá vốn bán hàng = ${giaVonDung}`, bc.giaVonBanHang);
ok(gan(bc.doanhThuBanHang, 1000000 + 1400000) && gan(bc.doanhThu, 2400000) && bc.soPhieuXuat === 2 && bc.soPhieuNhap === 1, 'doanh thu + số phiếu', bc);
ok(gan(bc.thueDauRa, 70000 + 112000) && gan(bc.thueDauVao, 220000), 'thuế đầu ra/đầu vào', { ra: bc.thueDauRa, vao: bc.thueDauVao });
const topCap = bc.topBanChay.find(t => t.ten === 'Dây cáp mạng Cat5E');
ok(topCap && topCap.soLuong === 200 && topCap.dvt === 'Mét', 'top bán chạy cộng số Mét quy đổi (50 + 150)', bc.topBanChay);
ok(bc.topKhachHang.length === 2 && bc.topKhachHang.some(k => k.ten === 'Khách lẻ'), 'top khách hàng gộp khách lẻ', bc.topKhachHang);

console.log('6. Xoá phiếu -> tồn tính lại từ sổ (bản GAS hoàn 1 thay vì 300 khi phiếu theo Cuộn)');
await donVaXoa('xoaPhieuXuat', xb2.idPhieu);
let hh = await api('getHangHoaList');
ok(hh.find(h => h.MaHH === 'CAP').TonKho === 250, 'xoá phiếu bán 0,5 Cuộn -> tồn cáp về 250', hh.find(h => h.MaHH === 'CAP'));
const tl = await api('tinhLaiTonKho', { maHH: 'CAP' });
ok(tl.tonKhoMoi === 250 && tl.giaVonMoi === 5000 && tl.soSuKien === 2, 'nút "Tính lại tồn kho" trả đúng', tl);

console.log('7. Thanh toán + Sổ quỹ trong 1 giao dịch');
const tt = await api('capNhatDaThuKH', { idPhieu: xb.idPhieu, soTien: 500000, phuongThuc: 'ChuyenKhoan' });
ok(tt.banGhiQuy && tt.banGhiQuy.Loai === 'Thu' && tt.banGhiQuy.NhomMuc === 'BanHang' && tt.banGhiQuy.NguonGoc === 'XuatBan:' + xb.idPhieu, 'ghi thu vào Sổ quỹ đúng nguồn gốc', tt);
ok(await apiLoi('capNhatDaThuKH', { idPhieu: 'KHONGCO', soTien: 1 }) === 'KHONG_TIM_THAY_PHIEU', 'phiếu không tồn tại -> lỗi, không ghi quỹ');
await api('capNhatDaTraNCC', { idPhieu: nk.idPhieu, soTien: 2720000, phuongThuc: 'TienMat' });
let soDu = await api('getSoDuQuy');
ok(soDu.chuyenKhoan.thu === 500000 && soDu.tienMat.chi === 2720000 && soDu.tienMat.soDu === 1000000 - 2720000, 'số dư quỹ theo phương thức + số dư đầu kỳ', soDu);

console.log('8. Webhook SePay: khớp mã phiếu, chống ghi trùng');
const wh = { id: 987654, gateway: 'MSB', transactionDate: '2026-09-02 10:00:00', content: `CK THANH TOAN ${xb.idPhieu.toLowerCase()} CAM ON`, transferType: 'in', transferAmount: 570000, referenceCode: 'FT123' };
let w = await goi(wh, '/webhook/sepay?secret=sai');
ok(w.success === false && w.error === 'SAI_MA_BI_MAT_WEBHOOK', 'sai secret bị chặn');
w = await goi(wh, '/webhook/sepay?secret=bi-mat-sepay-abc');
ok(w.success && w.ketQua.khop && w.ketQua.idPhieu === xb.idPhieu, 'khớp đúng phiếu xuất (không phân biệt hoa thường)', w);
w = await goi(wh, '/webhook/sepay?secret=bi-mat-sepay-abc');
ok(w.success && /trước đó/.test(w.ghiChu || ''), 'SePay gửi lại cùng giao dịch -> bỏ qua', w);
w = await fetch(API + '/webhook/sepay', { method: 'POST', body: JSON.stringify(wh), headers: { Authorization: 'Apikey bi-mat-sepay-abc' } }).then(r => r.json());
ok(w.success && /trước đó/.test(w.ghiChu || ''), 'xác thực bằng header Apikey cũng chạy, vẫn chặn trùng', w);
const dsXb = await api('getXuatBanList', { gioiHan: 200 });
ok(dsXb.find(x => x.IDPhieu === xb.idPhieu).DaThu === 1070000, 'đã thu cộng đúng 1 lần = 500.000 + 570.000', dsXb.find(x => x.IDPhieu === xb.idPhieu));
w = await goi({ id: 111, content: 'chuyen tien linh tinh', transferType: 'in', transferAmount: 99000 }, '/?secret=bi-mat-sepay-abc');
ok(w.success && w.ketQua && w.ketQua.khop === false, 'POST vào gốc kiểu GAS cũ vẫn nhận, không khớp -> ghi Thu khác', w);
w = await goi({ id: 112, content: 'x', transferType: 'out', transferAmount: 5000 }, '/webhook/sepay?secret=bi-mat-sepay-abc');
ok(w.success && /tiền ra/.test(w.ghiChu), 'giao dịch tiền ra bị bỏ qua');
soDu = await api('getSoDuQuy');
ok(soDu.chuyenKhoan.thu === 500000 + 570000 + 99000, 'Sổ quỹ chuyển khoản chỉ cộng 1 lần mỗi giao dịch', soDu.chuyenKhoan);

console.log('9. Sửa chữa + Gia công');
const sc = await api('saveSuaChua', { data: { Ngay: '2026-09-04', TenKH: 'Khách lẻ A', SDT: '0908000111', ThietBi: 'Laptop Dell', TienCong: 300000, TienCongThueSuat: '8', BaoHanhNgay: 30, TrangThai: 'TiepNhan',
  items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 150000, ThueSuat: '10', DVT: 'Cái' }] } });
ok(sc.tongTienTruocThue === 450000 && sc.tongTienThue === 24000 + 15000 && sc.tonKhoCapNhat.CHUOT.TonKho === 7 && sc.phieu.SDT === '0908000111', 'phiếu sửa chữa + trừ linh kiện', sc);
await api('capNhatTrangThaiSuaChua', { idPhieu: sc.idPhieu, trangThai: 'DaGiaoTra', ngayHoanThanh: '2026-09-05' });
await api('capNhatHoaDonSuaChua', { idPhieu: sc.idPhieu, soHDDT: '0000456', kyHieuHD: '1C26TPL' });
await api('capNhatDaThuSuaChua', { idPhieu: sc.idPhieu, soTien: 489000, phuongThuc: 'TienMat' });
const dsSc = await api('getSuaChuaList', { gioiHan: 200 });
const scDong = dsSc.find(x => x.IDPhieu === sc.idPhieu);
ok(scDong.TrangThai === 'DaGiaoTra' && scDong.NgayHoanThanh === '2026-09-05' && scDong.SoHDDT === '0000456' && scDong.TrangThaiHD === 'DaXuat' && scDong.DaThu === 489000, 'cập nhật trạng thái/HĐ/thu tiền sửa chữa', scDong);
const gc = await api('saveGiaCong', { data: { Loai: 'ThueNgoaiGiaCong', Ngay: '2026-09-05', TenDoiTac: 'Xưởng in', MoTaCongViec: 'In 500 tờ rơi', SoLuongSanPham: 500, ChiPhiGiaCong: 1000000, ThueSuatGiaCong: '8', items: [] } });
ok(gc.chiPhiSauThue === 1080000 && gc.phieu.DaTra === 0, 'phiếu gia công thuê ngoài');
const gcTT = await api('capNhatThanhToanGiaCong', { idPhieu: gc.idPhieu, loaiTien: 'DaTra', soTien: 1080000, phuongThuc: 'ChuyenKhoan' });
ok(gcTT.banGhiQuy.Loai === 'Chi' && gcTT.banGhiQuy.NhomMuc === 'GiaCong', 'trả tiền gia công -> Chi, nhóm GiaCong');
ok(await apiLoi('capNhatThanhToanGiaCong', { idPhieu: gc.idPhieu, loaiTien: 'TongTien); DROP TABLE x; --', soTien: 1 }) === 'LOAI_TIEN_KHONG_HOP_LE', 'loaiTien lạ bị chặn (không ghép thẳng vào SQL)');
const gc2 = await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: '2026-09-05', TenDoiTac: 'Khách B', MoTaCongViec: 'Bấm cáp', ChiPhiGiaCong: 200000, ThueSuatGiaCong: '10',
  items: [{ MaHH: 'CAP', SoLuong: 20, DonGia: 0, ThueSuat: '0', DVT: 'Mét' }] } });
ok(gc2.tonKhoCapNhat.CAP.TonKho === 230, 'gia công dùng 20 Mét cáp -> tồn 230');
await donVaXoa('xoaPhieuGiaCong', gc2.idPhieu);
hh = await api('getHangHoaList');
ok(hh.find(h => h.MaHH === 'CAP').TonKho === 250, 'xoá phiếu gia công -> tồn về 250');

console.log('10. Công nợ, dashboard, danh sách dang dở');
const cn = await api('getCongNo');
ok(cn.phaiThu.length === 0 && cn.phaiTra.length === 0, 'mọi phiếu đã thanh toán đủ -> không còn công nợ', cn);
const xb3 = await api('saveXuatBan', { data: { Ngay: '2026-08-15', TenKH: '', items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 150000, ThueSuat: '10' }] } });
const cn2 = await api('getCongNo');
ok(cn2.phaiThu.length === 1 && cn2.phaiThu[0].doiTac === 'Khách lẻ' && cn2.phaiThu[0].conNo === 165000, 'công nợ phiếu còn nợ', cn2.phaiThu);
const cntd = await api('getCongNoTheoDoiTac');
ok(cntd.phaiThuTheoKH[0].ten === 'Khách lẻ' && cntd.phaiThuTheoKH[0].tongNo === 165000, 'công nợ gộp theo đối tác');
const db = await api('getDashboard');
ok(typeof db.doanhThuThangNay === 'number' && db.congNoPhaiThu === 165000 && db.soLuongHangHoa === 2 && db.soLuongDichVu === 1 && db.suaChuaDangXuLy === 0, 'dashboard', db);
ok(db.hangSapHet.length === 0, 'không có hàng dưới mức tối thiểu');
ok(Array.isArray(db.chuoi12Thang) && db.chuoi12Thang.length === 12 && db.chuoi12Thang.every(m => /^\d{4}-\d{2}$/.test(m.thang) && ['doanhThu', 'loiNhuan', 'nhapKho'].every(k => typeof m[k] === 'number')), 'dashboard: chuỗi 12 tháng đủ 12 điểm, đủ trường', db.chuoi12Thang);
ok(db.chuoi12Thang[11].thang === db.chuoi12Thang[11].thang && db.chuoi12Thang.map(m => m.thang).join() === [...db.chuoi12Thang.map(m => m.thang)].sort().join(), 'dashboard: các tháng xếp tăng dần');
ok(typeof db.doanhThuNam === 'number' && Number(db.namHienTai) >= 2026 && db.noQuaHan && typeof db.noQuaHan.so === 'number' && db.baoGiaCho && typeof db.baoGiaCho.so === 'number' && typeof db.tienChuaXuatHD === 'number', 'dashboard: doanh thu năm, nợ quá hạn, báo giá chờ, tiền chưa xuất HĐ', { dtn: db.doanhThuNam, nam: db.namHienTai, q: db.noQuaHan, b: db.baoGiaCho, t: db.tienChuaXuatHD });
const init = await api('getInitData');
ok(init.hangHoaList.length === 3 && init.xuatBanList.length === 2 && init.nhapKhoList.length === 1 && init.suaChuaList.length === 1 && init.giaCongList.length === 1, 'getInitData', Object.fromEntries(Object.entries(init).map(([k, v]) => [k, v.length])));
ok(init.xuatBanList.every(x => x.GhiChu === '' || typeof x.GhiChu === 'string'), 'ô trống trả về chuỗi rỗng như Google Sheet (không phải null)');
const ss = await api('getSoSanhThangHienTai');
ok(ss.thangNay && ss.thangTruoc && typeof ss.phanTramDoanhThu === 'number', 'so sánh tháng');
ok((await api('getBaoCaoTonKho')).length === 2, 'báo cáo tồn kho chỉ hàng hoá');

console.log('11. Hoá đơn hàng loạt + nhập bảng kê');
const bulk = await api('bulkCapNhatHoaDon', { items: [
  { sheetType: 'xuat', idPhieu: xb.idPhieu, soHDDT: '0000789', kyHieuHD: '1C26TPL' }, { sheetType: 'nhap', idPhieu: nk.idPhieu, soHDDT: '0000999' },
  { sheetType: 'xuat', idPhieu: 'KHONGCO', soHDDT: '1' }, { sheetType: 'abc', idPhieu: 'x' }] });
ok(bulk.thanhCong === 2 && bulk.loi.length === 2, 'bulkCapNhatHoaDon: 2 đúng, 2 lỗi báo rõ', bulk);
const xbSau = (await api('getXuatBanList', { gioiHan: 0 })).find(x => x.IDPhieu === xb.idPhieu);
ok(xbSau.SoHDDT === '0000789' && xbSau.TrangThaiHD === 'DaXuat', 'số HĐ giữ số 0 đầu, trạng thái Đã xuất');
const invs = [
  { loai: 'nhap', ngay: '2026-07-01', soHD: '555', kyHieu: 'K1', mst: '301234567', tenDoiTac: 'Công ty Ngôi Sao Lớn', daThanhToanDu: true,
    items: [{ tenHang: 'Ổ cứng SSD 256GB', dvt: 'Cái', soLuong: 5, donGia: 600000, thueSuat: '10', loaiHangHoa: 'HangHoa' }] },
  { loai: 'xuat', ngay: '2026-07-10', soHD: '777', kyHieu: 'C1', mst: '0399999999', tenDoiTac: 'Công ty ABC', daThanhToanDu: false,
    items: [{ tenHang: 'ổ cứng  SSD 256GB', dvt: 'Cái', soLuong: 2, donGia: 900000, thueSuat: '10' }, { tenHang: 'Phí lắp đặt', dvt: '', soLuong: 1, donGia: 100000, thueSuat: '8', loaiHangHoa: 'DichVu' }] },
  { loai: 'xuat', ngay: '2026-07-11', soHD: '778', mst: MST(), tenDoiTac: 'Nhầm', items: [{ tenHang: 'x', soLuong: 1, donGia: 1 }] }
];
function MST() { return '0317838601'; }
const imp = await api('importChiTietBKMVBR', { invoices: invs });
ok(imp.thanhCong === 2 && imp.daTonTai === 0 && imp.loi.length === 1 && /MST_TRUNG/.test(imp.loi[0].error), 'nhập BKMV/BKBR: 2 tạo, 1 bị chặn MST công ty', imp);
hh = await api('getHangHoaList');
const ssd = hh.find(h => h.TenHH === 'Ổ cứng SSD 256GB');
ok(ssd && ssd.TonKho === 3 && ssd.GiaVonTB === 600000, 'SSD: nhập 5 bán 2 (tên khác hoa thường/khoảng trắng vẫn khớp 1 mặt hàng), giá vốn 600k', ssd);
ok(hh.filter(h => chuan(h.TenHH) === 'ổ cứng ssd 256gb').length === 1, 'không tạo trùng mặt hàng');
function chuan(s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' '); }
const ncc = await api('getNhaCungCapList');
ok(ncc.length === 1, 'NCC khớp theo MST dù file mất số 0 đầu (301234567 -> 0301234567)', ncc);
const imp2 = await api('importChiTietBKMVBR', { invoices: invs.slice(0, 2) });
ok(imp2.thanhCong === 0 && imp2.daTonTai === 2, 'nhập lại cùng file -> bỏ qua hoá đơn đã có', imp2);
const xbSSD = (await api('getXuatBanList', { gioiHan: 0 })).find(x => x.SoHDDT === '777');
const ctSSD = await api('getXuatBanDetail', { idPhieu: xbSSD.IDPhieu });
ok(ctSSD.items.find(i => i.TenHH.includes('SSD')).GiaVon === 600000, 'dòng bán SSD chụp giá vốn 600k (nhập trước trong cùng lô)', ctSSD.items);
const ls = await api('importLichSuTuBangKe', { items: [
  { loai: 'xuat', Ngay: '2025-05-20', TenDoiTac: 'Công ty ABC', MST: '0399999999', SoHDDT: '11', KyHieuHD: 'C23', TongTien: 5000000, daThanhToanDu: true },
  { loai: 'nhap', Ngay: '2025-05-21', TenDoiTac: 'NCC Mới', MST: '0388888888', SoHDDT: '12', TongTien: 3000000, daThanhToanDu: false }] });
ok(ls.thanhCong === 2 && ls.loi.length === 0, 'nhập lịch sử bảng kê', ls);
hh = await api('getHangHoaList');
ok(hh.filter(h => h.MaHH === 'HH-LICHSU').length === 1 && hh.find(h => h.MaHH === 'HH-LICHSU').Loai === 'DichVu', 'tạo đúng 1 mặt hàng giữ chỗ HH-LICHSU');

console.log('11b. Chống nhập trùng hoá đơn khi số HĐ lệch số 0 đầu ("1794" vs "00001794")');
{
  const nccNS = (await api('getNhaCungCapList')).find(n => n.MST === '0301234567');
  const tonSSD = async () => (await api('getHangHoaList')).find(h => h.MaHH === ssd.MaHH).TonKho;
  const ton0 = await tonSSD();
  // Trường hợp thật: nhập tay trước, ghi số HĐ "1794"; sau đó nhập bảng kê BKMV mới ghi "00001794"
  const tay = await api('saveNhapKho', { data: { Ngay: '2026-08-10', MaNCC: nccNS.MaNCC, TenNCC: nccNS.TenNCC, SoHDMuaVao: '1794',
    items: [{ MaHH: ssd.MaHH, SoLuong: 120, DonGia: 18036, ThueSuat: '0', DonViDaChon: 'goc' }] } });
  ok(!!tay.idPhieu && await tonSSD() === ton0 + 120, 'nhập tay HĐ 1794 -> +120', tay.idPhieu);
  const bk = await api('importChiTietBKMVBR', { invoices: [{ loai: 'nhap', ngay: '2026-08-08', soHD: '00001794', mst: '0301234567', tenDoiTac: 'Công ty Ngôi Sao Lớn',
    items: [{ tenHang: 'Ổ cứng SSD 256GB', dvt: 'Cái', soLuong: 120, donGia: 18036, thueSuat: '0', loaiHangHoa: 'HangHoa' }] }] });
  ok(bk.thanhCong === 0 && bk.daTonTai === 1 && bk.dsDaTonTai[0].soHD === '00001794', 'bảng kê ghi "00001794" -> nhận ra đã có, bỏ qua', bk);
  ok(await tonSSD() === ton0 + 120, 'tồn kho KHÔNG bị cộng 2 lần (không lên 240)');
  // Chiều ngược lại: đã nhập từ bảng kê ("555", 07/2026), nhập tay lại "000555" -> hỏi xác nhận
  const eTrung = await apiLoi('saveNhapKho', { data: { Ngay: '2026-07-05', MaNCC: nccNS.MaNCC, SoHDMuaVao: ' 000555 ',
    items: [{ MaHH: ssd.MaHH, SoLuong: 1, DonGia: 1, ThueSuat: '0', DonViDaChon: 'goc' }] } });
  ok(/^HOA_DON_DA_NHAP/.test(eTrung || ''), 'nhập tay trùng số HĐ đã có -> báo HOA_DON_DA_NHAP', eTrung);
  const choPhep = await api('saveNhapKho', { data: { Ngay: '2026-07-05', MaNCC: nccNS.MaNCC, SoHDMuaVao: '000555', choPhepTrungSoHD: true,
    items: [{ MaHH: ssd.MaHH, SoLuong: 1, DonGia: 1, ThueSuat: '0', DonViDaChon: 'goc' }] } });
  ok(!!choPhep.idPhieu, 'người dùng xác nhận là hoá đơn khác -> vẫn lưu được');
  await donVaXoa('xoaPhieuNhap', choPhep.idPhieu);
  const namKhac = await api('saveNhapKho', { data: { Ngay: '2025-07-05', MaNCC: nccNS.MaNCC, SoHDMuaVao: '555',
    items: [{ MaHH: ssd.MaHH, SoLuong: 1, DonGia: 1, ThueSuat: '0', DonViDaChon: 'goc' }] } });
  ok(!!namKhac.idPhieu, 'cùng số HĐ nhưng khác năm (số HĐ đánh lại từ đầu mỗi năm) -> không chặn');
  await donVaXoa('xoaPhieuNhap', namKhac.idPhieu);
  const bkNamKhac = await api('importChiTietBKMVBR', { invoices: [{ loai: 'nhap', ngay: '2024-07-05', soHD: '0000555', mst: '0301234567', tenDoiTac: 'Công ty Ngôi Sao Lớn',
    items: [{ tenHang: 'Phí dịch vụ năm sau', dvt: '', soLuong: 1, donGia: 1000, thueSuat: '0', loaiHangHoa: 'DichVu' }] }] });
  ok(bkNamKhac.thanhCong === 1 && bkNamKhac.daTonTai === 0, 'bảng kê năm khác trùng số 555 -> vẫn nhập (khác năm)', bkNamKhac);
  await donVaXoa('xoaPhieuNhap', tay.idPhieu);
  ok(await tonSSD() === ton0, 'dọn dữ liệu thử, tồn SSD trở lại như cũ');
}

console.log('12. Sổ quỹ tự do, người dùng, phân quyền, xuất Excel');
const tc = await api('saveThuChi', { data: { Loai: 'Chi', Ngay: '2026-09-06', NhomMuc: 'Luong', SoTien: 5000000, PhuongThuc: 'TienMat', MoTa: 'Lương T8' } });
ok(tc.phieu.NhomMuc === 'Luong', 'ghi chi lương');
ok(await apiLoi('xoaThuChi', { idPhieu: tt.banGhiQuy.IDPhieu }) === 'CHI_XOA_DUOC_KHOAN_TU_DO', 'không xoá được khoản tự sinh từ phiếu');
await api('xoaThuChi', { idPhieu: tc.idPhieu });
const lq = await api('getSoQuyList', { tuNgay: '2026-01-01', denNgay: '2099-12-31', loai: 'Thu', phuongThuc: '' }); // khoản thu tự sinh mang ngày chạy test -> không lọc cứng 1 tháng
ok(lq.every(r => r.Loai === 'Thu') && lq.length >= 3, 'lọc sổ quỹ', lq.length);
const nd = await api('saveNguoiDung', { data: { HoTen: 'Kế toán', TenDangNhap: 'ketoan', VaiTro: 'KeToan', MatKhauMoi: 'ketoan123' } });
ok(nd.created, 'tạo người dùng');
ok(await apiLoi('saveNguoiDung', { data: { HoTen: 'X', TenDangNhap: 'ketoan', MatKhauMoi: 'abcdef' } }) === 'TEN_DANG_NHAP_DA_TON_TAI', 'trùng tên đăng nhập bị chặn');
ok((await api('getNguoiDungList')).every(u => !('MatKhauHash' in u)), 'danh sách người dùng không lộ mật khẩu băm');
const adminToken = TOKEN;
lg = await goi({ action: 'login', tenDangNhap: 'ketoan', password: 'ketoan123' });
TOKEN = lg.token;
ok(await apiLoi('xoaPhieuXuat', { idPhieu: xb.idPhieu }) === 'KHONG_CO_QUYEN', 'kế toán không được xoá phiếu');
ok(await apiLoi('suaPhieuXuat', { idPhieu: xb.idPhieu, data: { items: [] } }) === 'KHONG_CO_QUYEN', 'kế toán không được sửa phiếu xuất bán');
ok(await apiLoi('exportTable', { table: 'HangHoa' }) === 'KHONG_CO_QUYEN', 'kế toán không được xuất toàn bộ dữ liệu');
ok(await apiLoi('apDungDonViDongCu', { maHH: 'X', dong: [] }) === 'KHONG_CO_QUYEN', 'kế toán không được sửa đơn vị dòng phiếu cũ');
ok(Array.isArray(await api('getCongNo').then(r => r.phaiThu)), 'kế toán xem được công nợ');
await api('doiMatKhau', { matKhauCu: 'ketoan123', matKhauMoi: 'moi12345' });
ok(await apiLoi('doiMatKhau', { matKhauCu: 'sai', matKhauMoi: 'moi12345' }) === 'SAI_MAT_KHAU_CU', 'đổi mật khẩu sai mật khẩu cũ');
TOKEN = adminToken;
await api('khoaMoNguoiDung', { maNV: nd.maNV, trangThai: 'Locked' });
lg = await goi({ action: 'login', tenDangNhap: 'ketoan', password: 'moi12345' });
ok(lg.error === 'TAI_KHOAN_BI_KHOA', 'khoá tài khoản -> không đăng nhập được');
const ex = await api('exportTable', { table: 'XuatBanCT', offset: 0 });
ok(ex.cols.includes('SoLuongQuyDoi') && ex.rows.length >= 4 && ex.conTiep === false, 'xuất bảng ra Excel (có cột quy đổi)', ex.cols);
const exND = await api('exportTable', { table: 'NguoiDung' });
ok(!exND.cols.includes('MatKhauHash'), 'xuất NguoiDung không kèm mật khẩu băm');
ok(await apiLoi('exportTable', { table: 'Phien' }) === 'BANG_KHONG_HOP_LE', 'không xuất được bảng phiên đăng nhập');
const cfg = await api('getCauHinhThanhToan');
ok(cfg.webhookUrl.endsWith('/webhook/sepay?secret=bi-mat-sepay-abc') && cfg.bankBin === '970426', 'URL webhook mới trỏ thẳng Worker', cfg.webhookUrl);
const nk2 = (await api('getNhatKy'));
ok(nk2.length > 5 && !nk2.some(l => /phuonglinh2026|moi12345|"token"/.test(l.ChiTiet)), 'nhật ký không lưu mật khẩu/token', nk2.slice(0, 3));
ok(await apiLoi('actionKhongCo') && (await apiLoi('actionKhongCo')).startsWith('UNKNOWN_ACTION'), 'action lạ báo UNKNOWN_ACTION');

console.log('12b. Đơn vị lớn (Cuộn) nhập từ bảng kê trước khi khai hệ số -> sửa lại dòng cũ');
{
  const invCap = [{ loai: 'nhap', ngay: '2026-08-01', soHD: '4412', mst: '0311111111', tenDoiTac: 'NCC Cáp', daThanhToanDu: false,
    items: [{ tenHang: 'Cáp mạng Cat5E 100m/cuộn', dvt: 'Cuộn', soLuong: 1, donGia: 1000000, thueSuat: '10', loaiHangHoa: 'HangHoa' }] }];
  await api('importChiTietBKMVBR', { invoices: invCap });
  let cap = (await api('getHangHoaList')).find(h => h.TenHH === 'Cáp mạng Cat5E 100m/cuộn');
  ok(cap && cap.TonKho === 1 && cap.GiaVonTB === 1000000, 'tái hiện lỗi cũ: chưa khai hệ số -> kho 1, giá 1tr', cap);
  await api('saveHangHoa', { data: { ...cap, DVT: 'Mét', DVTNhap: 'Cuộn', HeSoQuyDoi: 100 } });
  const ds = await api('getDongTheoDonVi', { maHH: cap.MaHH });
  ok(ds.dong.length === 1 && ds.dong[0].Bang === 'NhapKhoCT' && ds.dong[0].DVT === 'Cuộn' && ds.dong[0].SoLuongQuyDoi === 1, 'liệt kê dòng cũ (có lưu ĐVT hoá đơn)', ds.dong);
  ok(/BANG_KHONG_HOP_LE/.test(await apiLoi('apDungDonViDongCu', { maHH: cap.MaHH, dong: [{ Bang: 'NguoiDung', ID: 1, DonVi: 'nhap' }] })), 'chặn tên bảng lạ');
  const ap = await api('apDungDonViDongCu', { maHH: cap.MaHH, dong: [{ Bang: 'NhapKhoCT', ID: ds.dong[0].ID, DonVi: 'nhap' }] });
  ok(ap.soDongCapNhat === 1 && ap.tonKhoMoi === 100 && ap.giaVonMoi === 10000, 'áp hệ số: 1 Cuộn -> 100 Mét, giá vốn 10.000đ/Mét', ap);
  const ban = await api('saveXuatBan', { data: { Ngay: '2026-08-05', items: [{ MaHH: cap.MaHH, SoLuong: 50, DonGia: 12000, ThueSuat: '10', DonViDaChon: 'goc', DVT: 'Mét' }] } });
  ok(ban.tonKhoCapNhat[cap.MaHH].TonKho === 50, 'bán 50 Mét -> còn 50 Mét', ban.tonKhoCapNhat);
  const ctBan = await api('getXuatBanDetail', { idPhieu: ban.idPhieu });
  ok(ctBan.items[0].GiaVon === 10000 && ctBan.items[0].SoLuongQuyDoi * ctBan.items[0].GiaVon === 500000, 'giá vốn xuất 500.000đ, lãi 100.000đ', ctBan.items);
  ok(/KHONG_DU_TON_KHO/.test(await apiLoi('saveXuatBan', { data: { Ngay: '2026-08-06', items: [{ MaHH: cap.MaHH, SoLuong: 1, DonGia: 1000000, DonViDaChon: 'nhap' }] } })), 'bán 1 Cuộn (=100 Mét) khi còn 50 Mét bị chặn');
  // Hoá đơn mới ghi "cuộn" (khác hoa/thường) -> tự nhân hệ số
  const imp3 = await api('importChiTietBKMVBR', { invoices: [{ ...invCap[0], soHD: '4413', ngay: '2026-08-10', items: [{ ...invCap[0].items[0], dvt: 'cuộn', soLuong: 2, donGia: 1200000 }] }] });
  cap = (await api('getHangHoaList')).find(h => h.MaHH === cap.MaHH);
  ok(imp3.thanhCong === 1 && cap.TonKho === 250 && cap.GiaVonTB === Math.round((50 * 10000 + 200 * 12000) / 250), 'bảng kê mới ghi "cuộn" tự quy ra 200 Mét, bình quân lại giá', cap);
  const imp4 = await api('importChiTietBKMVBR', { invoices: [{ ...invCap[0], soHD: '4414', ngay: '2026-08-11', items: [{ ...invCap[0].items[0], dvt: 'Thùng', soLuong: 1, donGia: 1 }] }] });
  ok(imp4.canhBaoDonVi.length === 1 && imp4.canhBaoDonVi[0].dvtHoaDon === 'Thùng', 'ĐVT lạ trên hoá đơn -> cảnh báo', imp4.canhBaoDonVi);
  // Đổi ngược dòng về đơn vị chính: tồn + giá vốn dòng bán tính lại theo đúng thứ tự thời gian
  const ds2 = await api('getDongTheoDonVi', { maHH: cap.MaHH });
  const back = await api('apDungDonViDongCu', { maHH: cap.MaHH, dong: [{ Bang: 'NhapKhoCT', ID: ds2.dong[0].ID, DonVi: 'goc' }] });
  ok(back.tonKhoMoi === 1 - 50 + 200 + 1, 'đổi ngược về đơn vị chính -> tồn tính lại', back);
  const ctBan2 = await api('getXuatBanDetail', { idPhieu: ban.idPhieu });
  ok(ctBan2.items[0].GiaVon === 1000000, 'giá vốn dòng bán cũ được ghi lại theo sổ', ctBan2.items);
  await api('apDungDonViDongCu', { maHH: cap.MaHH, dong: [{ Bang: 'NhapKhoCT', ID: ds2.dong[0].ID, DonVi: 'nhap' }] });
  const ctBan3 = await api('getXuatBanDetail', { idPhieu: ban.idPhieu });
  ok(ctBan3.items[0].GiaVon === 10000, 'áp lại hệ số -> giá vốn dòng bán về 10.000đ/Mét', ctBan3.items);
}

console.log('13. Đổi loại Hàng hoá -> Dịch vụ tính lại tồn, sửa danh mục');
const sv = await api('saveHangHoa', { data: { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', Loai: 'DichVu', DVT: 'Cái', GiaBan: 150000, TonKhoToiThieu: 1 } });
ok(sv.hangHoa.TonKho === 0, 'đổi sang Dịch vụ -> tồn 0', sv.hangHoa);
const sv2 = await api('saveHangHoa', { data: { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 150000, TonKhoToiThieu: 1 } });
ok(sv2.hangHoa.TonKho === 6, 'đổi lại Hàng hoá -> tồn tính lại từ sổ = 10 - 2 - 1 - 1 = 6', sv2.hangHoa);
const moi = await api('saveHangHoa', { data: { TenHH: 'Bàn phím', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 300000 } });
ok(moi.created && moi.hangHoa.TonKho === 0 && moi.hangHoa.MaHH.startsWith('HH'), 'thêm hàng mới');

console.log('14. Không xoá được mặt hàng / đối tác còn phiếu');
const eXoaHH = await apiLoi('deleteHangHoa', { maHH: 'CHUOT' });
ok(/^DANG_DUOC_SU_DUNG: .*phiếu nhập.*phiếu bán/.test(eXoaHH || ''), 'mặt hàng còn phiếu -> không xoá, báo rõ số phiếu', eXoaHH);
ok((await api('getHangHoaList')).some(h => h.MaHH === 'CHUOT'), 'mặt hàng vẫn còn trong danh mục');
ok((await api('deleteHangHoa', { maHH: moi.hangHoa.MaHH })).deleted, 'mặt hàng chưa có phiếu -> xoá được');
const nccCoPhieu = (await api('getNhaCungCapList')).find(n => n.MST === '0301234567');
ok(/^DANG_DUOC_SU_DUNG/.test(await apiLoi('deleteNhaCungCap', { maNCC: nccCoPhieu.MaNCC }) || ''), 'nhà cung cấp còn phiếu nhập -> không xoá');
const khCoPhieu = (await api('getKhachHangList')).find(k => k.MST === '0399999999');
ok(/^DANG_DUOC_SU_DUNG/.test(await apiLoi('deleteKhachHang', { maKH: khCoPhieu.MaKH }) || ''), 'khách hàng còn phiếu bán -> không xoá');
const khMoi = await api('saveKhachHang', { data: { TenKH: 'Khách thử xoá', MST: '' } });
const maKhMoi = khMoi.id;
ok(maKhMoi && (await api('deleteKhachHang', { maKH: maKhMoi })).deleted, 'khách hàng chưa có phiếu -> xoá được', khMoi);
console.log('15. Sửa phiếu (Xuất bán/Sửa chữa/Gia công) khi chưa xuất hoá đơn điện tử');
{
  const truoc = await api('getHangHoaList');
  const capTruoc = truoc.find(h => h.MaHH === 'CAP').TonKho;
  const chuotTruoc = truoc.find(h => h.MaHH === 'CHUOT').TonKho;
  const xbSua = await api('saveXuatBan', { data: { Ngay: '2026-09-07', TenKH: 'Khách sửa phiếu', items: [
    { MaHH: 'CAP', SoLuong: 20, DonGia: 10000, ThueSuat: '8', DonViDaChon: 'goc', DVT: 'Mét' },
    { MaHH: 'CHUOT', SoLuong: 1, DonGia: 150000, ThueSuat: '10', DVT: 'Cái' }
  ] } });
  ok(xbSua.phieu.TrangThaiHD === 'ChuaXuat', 'phiếu mới tạo để test sửa: chưa xuất HĐ');
  let hhSau = await api('getHangHoaList');
  ok(hhSau.find(h => h.MaHH === 'CAP').TonKho === capTruoc - 20 && hhSau.find(h => h.MaHH === 'CHUOT').TonKho === chuotTruoc - 1,
    'tồn sau khi tạo phiếu gốc', hhSau.filter(h => ['CAP', 'CHUOT'].includes(h.MaHH)));

  // Sửa: tăng CAP từ 20 lên 35 Mét, bỏ hẳn dòng CHUOT, đổi tên khách
  const suaXb = await api('suaPhieuXuat', { idPhieu: xbSua.idPhieu, data: { Ngay: '2026-09-07', TenKH: 'Khách sửa phiếu (đã đổi tên)', items: [
    { MaHH: 'CAP', SoLuong: 35, DonGia: 11000, ThueSuat: '8', DonViDaChon: 'goc', DVT: 'Mét' }
  ] } });
  ok(suaXb.phieu.TenKH === 'Khách sửa phiếu (đã đổi tên)' && gan(suaXb.phieu.TongTien, 35 * 11000 * 1.08), 'sửa phiếu xuất: đổi tên khách + tổng tiền tính lại', suaXb.phieu);
  ok(suaXb.tonKhoCapNhat.CAP.TonKho === capTruoc - 35, 'sửa phiếu xuất: tồn cáp tính lại đúng theo dòng MỚI (không cộng dồn với dòng cũ)', suaXb.tonKhoCapNhat);
  let ctSua = await api('getXuatBanDetail', { idPhieu: xbSua.idPhieu });
  ok(ctSua.items.length === 1 && ctSua.items[0].MaHH === 'CAP' && ctSua.items[0].SoLuong === 35, 'sửa phiếu xuất: dòng CHUOT cũ đã bị xoá, chỉ còn dòng CAP mới', ctSua.items);
  hhSau = await api('getHangHoaList');
  ok(hhSau.find(h => h.MaHH === 'CHUOT').TonKho === chuotTruoc, 'sửa phiếu xuất: bỏ dòng CHUOT -> tồn chuột hoàn về như trước khi tạo phiếu gốc', hhSau.find(h => h.MaHH === 'CHUOT'));

  // Sửa vượt tồn kho -> phải bị chặn, và QUAN TRỌNG: không được để lại nửa vời (xoá dòng cũ xong mới phát
  // hiện thiếu tồn) — dòng chi tiết cũ và tồn kho phải giữ NGUYÊN như trước khi thử sửa.
  const tonCapHienTai = hhSau.find(h => h.MaHH === 'CAP').TonKho;
  const eSua = await apiLoi('suaPhieuXuat', { idPhieu: xbSua.idPhieu, data: { items: [{ MaHH: 'CAP', SoLuong: tonCapHienTai + 999999, DonGia: 10000, ThueSuat: '8', DVT: 'Mét' }] } });
  ok(eSua && eSua.startsWith('KHONG_DU_TON_KHO'), 'sửa phiếu vượt tồn kho bị chặn', eSua);
  const ctSauLoi = await api('getXuatBanDetail', { idPhieu: xbSua.idPhieu });
  ok(ctSauLoi.items.length === 1 && ctSauLoi.items[0].SoLuong === 35, 'sửa thất bại -> dòng chi tiết CŨ vẫn còn nguyên (không bị xoá mất giữa chừng)', ctSauLoi.items);
  const hhSauLoi = await api('getHangHoaList');
  ok(hhSauLoi.find(h => h.MaHH === 'CAP').TonKho === tonCapHienTai, 'sửa thất bại -> tồn kho KHÔNG bị thay đổi gì (ghi 1 giao dịch duy nhất, không kẹt nửa chừng)', hhSauLoi.find(h => h.MaHH === 'CAP'));

  // Đánh dấu đã xuất HĐ rồi thử sửa -> bị chặn DA_XUAT_HOA_DON
  await api('capNhatHoaDonXuatBan', { idPhieu: xbSua.idPhieu, soHDDT: '0009999', kyHieuHD: '1C26TAB' });
  const eDaXuat = await apiLoi('suaPhieuXuat', { idPhieu: xbSua.idPhieu, data: { items: [{ MaHH: 'CAP', SoLuong: 1, DonGia: 1000, ThueSuat: '0', DVT: 'Mét' }] } });
  ok(eDaXuat && eDaXuat.startsWith('DA_XUAT_HOA_DON'), 'phiếu đã xuất HĐĐT -> không sửa được nữa', eDaXuat);

  // Sửa chữa: "sc" (mục 9) đã xuất HĐ -> bị chặn tương tự
  const eSc = await apiLoi('suaPhieuSuaChua', { idPhieu: sc.idPhieu, data: { ThietBi: 'Đổi tên', items: [] } });
  ok(eSc && eSc.startsWith('DA_XUAT_HOA_DON'), 'phiếu sửa chữa đã xuất HĐĐT -> không sửa được', eSc);

  // Gia công: "gc" (mục 9, thuê ngoài) chưa xuất HĐ -> sửa được, DaTra đã ghi nhận trước đó giữ nguyên
  const suaGc = await api('suaPhieuGiaCong', { idPhieu: gc.idPhieu, data: { TenDoiTac: 'Xưởng in (đã đổi)', MoTaCongViec: 'In 800 tờ rơi', SoLuongSanPham: 800, ChiPhiGiaCong: 1500000, ThueSuatGiaCong: '8', items: [] } });
  ok(suaGc.phieu.TenDoiTac === 'Xưởng in (đã đổi)' && suaGc.phieu.SoLuongSanPham === 800 && gan(suaGc.phieu.ChiPhiGiaCong, 1500000 * 1.08), 'sửa phiếu gia công: đổi mô tả + chi phí tính lại', suaGc.phieu);
  ok(suaGc.phieu.DaTra === 1080000, 'sửa phiếu gia công: không đụng tới DaTra đã ghi nhận trước đó', suaGc.phieu);

  ok(await apiLoi('suaPhieuXuat', { idPhieu: 'KHONGCO', data: { items: [{ MaHH: 'CAP', SoLuong: 1, DonGia: 1, ThueSuat: '0' }] } }) === 'KHONG_TIM_THAY_PHIEU', 'sửa phiếu không tồn tại -> báo lỗi rõ ràng');

  // Dọn dẹp: xoá phiếu vừa tạo để trả tồn CAP về đúng như trước mục 15 (không làm lệch các test khác dựa vào tồn CAP)
  await donVaXoa('xoaPhieuXuat', xbSua.idPhieu);
  const hhDonDep = await api('getHangHoaList');
  ok(hhDonDep.find(h => h.MaHH === 'CAP').TonKho === capTruoc, 'dọn dẹp: xoá phiếu test sửa -> tồn CAP trả về như trước mục 15', hhDonDep.find(h => h.MaHH === 'CAP'));
}

console.log('16. Thông tin công ty, báo giá -> chốt thành phiếu xuất, kiểm kê / tồn đầu kỳ (tự dọn, không làm lệch ui-test)');
{
  const hhTruoc = await api('getHangHoaList');
  const tonChuotTruoc = hhTruoc.find(h => h.MaHH === 'CHUOT').TonKho;
  const giaChuotTruoc = hhTruoc.find(h => h.MaHH === 'CHUOT').GiaVonTB;
  const tonCapTruoc = hhTruoc.find(h => h.MaHH === 'CAP').TonKho;

  // --- Thông tin công ty ---
  const ct0 = await api('getThongTinCongTy');
  ok(ct0.MST === '0317838601' && ct0.Ten.includes('PHƯƠNG LINH') && ct0.DieuKhoanBaoGia.length > 10 && ct0.NganHang.bankBin === '970426', 'thông tin công ty mặc định + kèm ngân hàng', ct0);
  const ct1 = await api('capNhatThongTinCongTy', { data: { SDT: '0983.642.606', DaiDien: 'Vũ Mạnh Hưng', TenNganHang: 'MSB' } });
  ok(ct1.SDT === '0983.642.606' && ct1.DaiDien === 'Vũ Mạnh Hưng' && ct1.MST === '0317838601' && ct1.NganHang.tenNganHang === 'MSB', 'lưu thông tin công ty, phần không sửa giữ mặc định', ct1);

  // --- Báo giá ---
  const bg = await api('saveBaoGia', { data: { Ngay: '2026-10-20', HieuLucDen: '2026-11-19', MaKH: 'KH1', TenKH: 'Trạm Y tế Linh Xuân', TieuDe: 'Báo giá chuột', items: [
    { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', SoLuong: 2, DonGia: 150000, ThueSuat: '8', DVT: 'Cái' },
    { MaHH: 'DV1', TenHH: 'Công cài đặt', SoLuong: 1, DonGia: 200000, ThueSuat: '8', DVT: 'lần' }] } });
  ok(bg.created && /^BG26-\d{4}$/.test(bg.phieu.SoBaoGia) && bg.phieu.TrangThai === 'Nhap', 'tạo báo giá, số báo giá dạng BG26-0001', bg.phieu);
  ok(gan(bg.phieu.TongTienTruocThue, 500000) && gan(bg.phieu.TongTienThue, 40000) && gan(bg.phieu.TongTien, 540000), 'báo giá tính đúng tiền + thuế', bg.phieu);
  const bg2 = await api('saveBaoGia', { data: { Ngay: '2026-10-21', TenKH: 'Khách chưa có trong danh mục', items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 160000, ThueSuat: '10' }] } });
  ok(Number(bg2.phieu.SoBaoGia.slice(5)) === Number(bg.phieu.SoBaoGia.slice(5)) + 1, 'số báo giá tăng dần', [bg.phieu.SoBaoGia, bg2.phieu.SoBaoGia]);
  const hhSauBG = await api('getHangHoaList');
  ok(hhSauBG.find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc, 'báo giá KHÔNG trừ tồn kho');
  const suaBg = await api('saveBaoGia', { data: { IDPhieu: bg.idPhieu, Ngay: '2026-10-20', MaKH: 'KH1', TenKH: 'Trạm Y tế Linh Xuân', TieuDe: 'Báo giá chuột (sửa)', items: [
    { MaHH: 'CHUOT', TenHH: 'Chuột Logitech', SoLuong: 3, DonGia: 150000, ThueSuat: '8', DVT: 'Cái' }] } });
  ok(suaBg.updated && suaBg.phieu.SoBaoGia === bg.phieu.SoBaoGia && gan(suaBg.phieu.TongTien, 486000), 'sửa báo giá giữ nguyên số, tính lại tiền', suaBg.phieu);
  ok((await api('getBaoGiaDetail', { idPhieu: bg.idPhieu })).items.length === 1, 'sửa báo giá thay toàn bộ dòng cũ');
  await api('capNhatTrangThaiBaoGia', { idPhieu: bg.idPhieu, trangThai: 'DaGui' });
  ok(await apiLoi('capNhatTrangThaiBaoGia', { idPhieu: bg.idPhieu, trangThai: 'DaChot' }) === 'TRANG_THAI_KHONG_HOP_LE', 'không tự đặt "Đã chốt" bằng tay (phải tạo phiếu xuất)');
  ok(await apiLoi('saveBaoGia', { data: { items: [] } }) === 'KHONG_CO_HANG_HOA', 'báo giá trống bị chặn');
  ok((await apiLoi('saveBaoGia', { data: { items: [{ MaHH: 'KHONGCO', SoLuong: 1, DonGia: 1 }] } }) || '').startsWith('KHONG_TIM_THAY_HANG_HOA'), 'báo giá có mặt hàng không tồn tại bị chặn');
  // Chốt: tạo phiếu xuất kèm IDBaoGia
  const xbBG = await api('saveXuatBan', { data: { Ngay: '2026-10-22', MaKH: 'KH1', TenKH: 'Trạm Y tế Linh Xuân', IDBaoGia: bg.idPhieu, items: [{ MaHH: 'CHUOT', TenHH: 'Chuột Logitech', SoLuong: 3, DonGia: 150000, ThueSuat: '8', DVT: 'Cái' }] } });
  let dsBG = await api('getBaoGiaList', { gioiHan: 200 });
  let bgSau = dsBG.find(b => b.IDPhieu === bg.idPhieu);
  ok(bgSau.TrangThai === 'DaChot' && bgSau.IDPhieuXuat === xbBG.idPhieu, 'tạo phiếu xuất từ báo giá -> báo giá "Đã chốt" + gắn mã phiếu xuất', bgSau);
  ok((await apiLoi('saveXuatBan', { data: { IDBaoGia: bg.idPhieu, items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 150000, ThueSuat: '8' }] } }) || '').startsWith('BAO_GIA_DA_CHOT'), 'không chốt 1 báo giá 2 lần (tránh trừ kho 2 lần)');
  ok((await apiLoi('saveBaoGia', { data: { IDPhieu: bg.idPhieu, items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 1 }] } }) || '').startsWith('BAO_GIA_DA_CHOT'), 'báo giá đã chốt không sửa được');
  ok((await apiLoi('saveXuatBan', { data: { IDBaoGia: 'KHONGCO', items: [{ MaHH: 'CHUOT', SoLuong: 1, DonGia: 1, ThueSuat: '0' }] } })) === 'KHONG_TIM_THAY_BAO_GIA', 'phiếu xuất trỏ tới báo giá không tồn tại bị chặn');
  const hhSauChot = await api('getHangHoaList');
  ok(hhSauChot.find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc - 3, 'chốt báo giá trừ kho đúng 1 lần');
  await donVaXoa('xoaPhieuXuat', xbBG.idPhieu);
  dsBG = await api('getBaoGiaList', { gioiHan: 200 });
  bgSau = dsBG.find(b => b.IDPhieu === bg.idPhieu);
  ok(bgSau.TrangThai === 'DaGui' && !bgSau.IDPhieuXuat, 'xoá phiếu xuất -> báo giá mở lại "Đã gửi"', bgSau);
  ok((await api('getHangHoaList')).find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc, 'xoá phiếu xuất -> tồn chuột về như cũ');
  ok((await apiLoi('deleteHangHoa', { maHH: 'CHUOT' }) || '').includes('dòng báo giá'), 'không xoá được mặt hàng đang có trong báo giá');

  // --- Kiểm kê ---
  const kk = await api('saveKiemKe', { data: { Loai: 'KiemKe', Ngay: '2026-10-23', GhiChu: 'Kiểm kê cuối tháng', items: [{ MaHH: 'CHUOT', SoLuong: tonChuotTruoc - 1, LyDo: 'Mất 1 cái' }, { MaHH: 'CAP', SoLuong: tonCapTruoc }] } });
  const hhSauKK = await api('getHangHoaList');
  ok(hhSauKK.find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc - 1 && hhSauKK.find(h => h.MaHH === 'CAP').TonKho === tonCapTruoc, 'kiểm kê: thiếu 1 cái -> tồn giảm 1, mặt hàng khớp không đổi', hhSauKK.filter(h => ['CHUOT', 'CAP'].includes(h.MaHH)));
  ok(hhSauKK.find(h => h.MaHH === 'CHUOT').GiaVonTB === giaChuotTruoc, 'kiểm kê thiếu không làm đổi giá vốn');
  ok(kk.soDongDieuChinh === 1 && kk.phieu.SoMatHang === 2 && kk.phieu.GiaTriChenhLech === -giaChuotTruoc, 'chỉ ghi điều chỉnh cho dòng lệch; giá trị chênh = −1 × giá vốn', kk);
  const kkCT = (await api('getKiemKeDetail', { idPhieu: kk.idPhieu })).items;
  const dongChuot = kkCT.find(x => x.MaHH === 'CHUOT');
  ok(dongChuot.TonSo === tonChuotTruoc && dongChuot.ThucTe === tonChuotTruoc - 1 && dongChuot.ChenhLech === -1 && dongChuot.LyDo === 'Mất 1 cái', 'chi tiết kiểm kê lưu số sổ / thực tế / chênh lệch', dongChuot);
  const exDC = await api('exportTable', { table: 'DieuChinhKho' });
  ok(exDC.cols.includes('IDPhieu') && exDC.rows.some(r => r.IDPhieu === kk.idPhieu && r.SoLuongQuyDoi === -1), 'dòng điều chỉnh kho gắn mã phiếu kiểm kê', exDC.rows.slice(-2));
  const kkThua = await api('saveKiemKe', { data: { Loai: 'KiemKe', items: [{ MaHH: 'CHUOT', SoLuong: tonChuotTruoc + 1 }] } });
  ok((await api('getHangHoaList')).find(h => h.MaHH === 'CHUOT').GiaVonTB === giaChuotTruoc, 'kiểm kê thừa ghi theo giá vốn hiện tại -> giá vốn không đổi');
  await api('xoaKiemKe', { idPhieu: kkThua.idPhieu });
  await api('xoaKiemKe', { idPhieu: kk.idPhieu });
  const hhSauXoaKK = await api('getHangHoaList');
  ok(hhSauXoaKK.find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc && hhSauXoaKK.find(h => h.MaHH === 'CHUOT').GiaVonTB === giaChuotTruoc, 'xoá phiếu kiểm kê -> tồn + giá vốn về như cũ');
  ok((await api('getKiemKeList')).every(p => p.IDPhieu !== kk.idPhieu), 'phiếu kiểm kê đã xoá không còn trong danh sách');
  ok(!(await api('exportTable', { table: 'DieuChinhKho' })).rows.some(r => r.IDPhieu === kk.idPhieu), 'xoá phiếu kiểm kê gỡ hết dòng điều chỉnh của phiếu');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'KiemKe', items: [{ MaHH: 'DV1', SoLuong: 1 }] } }) || '').startsWith('KHONG_PHAI_HANG_HOA'), 'kiểm kê dịch vụ bị chặn');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'KiemKe', items: [{ MaHH: 'CHUOT', SoLuong: 1 }, { MaHH: 'CHUOT', SoLuong: 2 }] } }) || '').startsWith('TRUNG_MAT_HANG'), 'trùng mặt hàng trong 1 phiếu bị chặn');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'KiemKe', items: [{ MaHH: 'CHUOT', SoLuong: -1 }] } }) || '').startsWith('SO_LUONG_KHONG_HOP_LE'), 'số thực tế âm bị chặn');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'Khac', items: [{ MaHH: 'CHUOT', SoLuong: 1 }] } })) === 'LOAI_KHONG_HOP_LE', 'loại phiếu lạ bị chặn');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'KiemKe', items: Array.from({ length: 151 }, (_, i) => ({ MaHH: 'X' + i, SoLuong: 1 })) } }) || '').startsWith('QUA_NHIEU_DONG'), 'quá 150 mặt hàng/phiếu bị chặn');

  // --- Tồn đầu kỳ cho hàng mua ngoài (tồn 0 -> nhập số lượng + giá vốn -> bán được) ---
  const cam = await api('saveHangHoa', { data: { TenHH: 'Camera Yoose 2 mắt (test)', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 880000, TonKhoToiThieu: 1 } });
  ok(await apiLoi('saveXuatBan', { data: { items: [{ MaHH: cam.maHH, SoLuong: 1, DonGia: 880000, ThueSuat: '8' }] } }) !== null, 'tồn 0 -> chưa bán được');
  ok((await apiLoi('saveKiemKe', { data: { Loai: 'TonDauKy', items: [{ MaHH: cam.maHH, SoLuong: 0, DonGia: 1 }] } }) || '').startsWith('SO_LUONG_KHONG_HOP_LE'), 'tồn đầu kỳ số lượng 0 bị chặn');
  const tdk = await api('saveKiemKe', { data: { Loai: 'TonDauKy', Ngay: '2026-10-01', items: [{ MaHH: cam.maHH, SoLuong: 3, DonGia: 500000, LyDo: 'Mua ngoài không hoá đơn' }] } });
  let camHH = (await api('getHangHoaList')).find(h => h.MaHH === cam.maHH);
  ok(camHH.TonKho === 3 && camHH.GiaVonTB === 500000 && tdk.phieu.GiaTriChenhLech === 1500000, 'tồn đầu kỳ: tồn 3, giá vốn 500.000', camHH);
  const xbCam = await api('saveXuatBan', { data: { Ngay: '2026-10-05', items: [{ MaHH: cam.maHH, SoLuong: 1, DonGia: 880000, ThueSuat: '8' }] } });
  const ctCam = (await api('getXuatBanDetail', { idPhieu: xbCam.idPhieu })).items[0];
  ok(ctCam.GiaVon === 500000 && xbCam.tonKhoCapNhat[cam.maHH].TonKho === 2, 'bán được sau khi nhập tồn đầu kỳ, giá vốn dòng bán = 500.000', [ctCam.GiaVon, xbCam.tonKhoCapNhat]);
  ok((await apiLoi('xoaKiemKe', { idPhieu: 'KHONGCO' })) === 'KHONG_TIM_THAY_PHIEU', 'xoá phiếu kiểm kê không tồn tại báo lỗi');

  // --- Phân quyền ---
  const ndKT = await api('saveNguoiDung', { data: { HoTen: 'Kế toán 2', TenDangNhap: 'ketoan2', VaiTro: 'KeToan', MatKhauMoi: 'ketoan456' } });
  const tokAdmin = TOKEN;
  TOKEN = (await goi({ action: 'login', tenDangNhap: 'ketoan2', password: 'ketoan456' })).token;
  ok((await api('getThongTinCongTy')).MST === '0317838601', 'nhân viên đọc được thông tin công ty (để in chứng từ)');
  ok(await apiLoi('capNhatThongTinCongTy', { data: { SDT: 'x' } }) === 'KHONG_CO_QUYEN', 'nhân viên không sửa được thông tin công ty');
  ok(await apiLoi('saveKiemKe', { data: { Loai: 'KiemKe', items: [{ MaHH: 'CHUOT', SoLuong: 0 }] } }) === 'KHONG_CO_QUYEN', 'nhân viên không lập được phiếu kiểm kê (chỉnh tồn kho)');
  ok(await apiLoi('xoaBaoGia', { idPhieu: bg2.idPhieu }) === 'KHONG_CO_QUYEN', 'nhân viên không xoá được báo giá');
  const bgNV = await api('saveBaoGia', { data: { TenKH: 'Khách NV', items: [{ MaHH: 'DV1', SoLuong: 1, DonGia: 200000, ThueSuat: '8' }] } });
  ok(bgNV.created, 'nhân viên tạo được báo giá');
  TOKEN = tokAdmin;
  await api('deleteNguoiDung', { maNV: ndKT.maNV });

  // --- Dọn dẹp ---
  await donVaXoa('xoaPhieuXuat', xbCam.idPhieu);
  await api('xoaKiemKe', { idPhieu: tdk.idPhieu });
  camHH = (await api('getHangHoaList')).find(h => h.MaHH === cam.maHH);
  ok(camHH.TonKho === 0, 'dọn dẹp: tồn camera test về 0', camHH);
  await api('deleteHangHoa', { maHH: cam.maHH });
  for (const id of [bg.idPhieu, bg2.idPhieu, bgNV.idPhieu]) await api('xoaBaoGia', { idPhieu: id });
  ok(!(await api('getBaoGiaList', { gioiHan: 0 })).length, 'dọn dẹp: xoá hết báo giá test');
  const hhCuoi = await api('getHangHoaList');
  ok(hhCuoi.find(h => h.MaHH === 'CHUOT').TonKho === tonChuotTruoc && hhCuoi.find(h => h.MaHH === 'CAP').TonKho === tonCapTruoc, 'dọn dẹp: tồn CHUOT/CAP đúng như trước mục 16');
}

console.log('17. Vá chỗ hở (xoá phiếu, huỷ thanh toán, công nợ theo mã) + 3 báo cáo chốt năm (tự dọn)');
{
  const sh = await api('saveHangHoa', { data: { TenHH: 'Hàng thử báo cáo', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 300 } });
  const HH = sh.hangHoa.MaHH;
  const kh1 = { MaKH: (await api('saveKhachHang', { data: { TenKH: 'Trùng Tên', MST: '111' } })).id, TenKH: 'Trùng Tên' };
  const kh2 = { MaKH: (await api('saveKhachHang', { data: { TenKH: 'Trùng Tên', MST: '222' } })).id, TenKH: 'Trùng Tên' };
  const ncc = { MaNCC: (await api('saveNhaCungCap', { data: { TenNCC: 'NCC thử báo cáo' } })).id, TenNCC: 'NCC thử báo cáo' };
  const dong = (sl, gia) => [{ MaHH: HH, SoLuong: sl, DonGia: gia, ThueSuat: '0', DVT: 'Cái' }];
  const nk1 = await api('saveNhapKho', { data: { Ngay: '2025-12-10', MaNCC: ncc.MaNCC, TenNCC: ncc.TenNCC, items: dong(10, 100) } });
  const nk2 = await api('saveNhapKho', { data: { Ngay: '2026-01-05', MaNCC: ncc.MaNCC, TenNCC: ncc.TenNCC, items: dong(10, 200) } });
  const x1 = await api('saveXuatBan', { data: { Ngay: '2025-12-20', MaKH: kh1.MaKH, TenKH: kh1.TenKH, items: dong(4, 300) } });
  const x2 = await api('saveXuatBan', { data: { Ngay: '2026-02-01', MaKH: kh1.MaKH, TenKH: 'Tên cũ trên phiếu', items: dong(5, 300) } });
  const x3 = await api('saveXuatBan', { data: { Ngay: '2026-02-02', MaKH: kh2.MaKH, TenKH: kh2.TenKH, items: dong(1, 300) } });
  const quyTruoc = await api('getSoDuQuy');

  const t1 = await api('capNhatDaThuKH', { idPhieu: x2.idPhieu, soTien: 600, phuongThuc: 'TienMat' });
  let loiXoa = await apiLoi('xoaPhieuXuat', { idPhieu: x2.idPhieu });
  ok(/^PHIEU_DA_THU_CHI: .*600 đ/.test(loiXoa || ''), 'phiếu đã thu tiền -> không xoá được, báo rõ số tiền', loiXoa);
  await api('capNhatHoaDonXuatBan', { idPhieu: x2.idPhieu, soHDDT: '77', kyHieuHD: '1C26' });
  loiXoa = await apiLoi('xoaPhieuXuat', { idPhieu: x2.idPhieu });
  ok(/^DA_XUAT_HOA_DON/.test(loiXoa || ''), 'phiếu đã xuất hoá đơn -> không xoá được', loiXoa);
  let hhT = (await api('getHangHoaList')).find(h => h.MaHH === HH);
  ok(hhT.TonKho === 10, 'bị chặn xoá thì tồn không đổi (20 nhập - 10 bán)', hhT);

  const tokAdmin = TOKEN;
  const ndBC = await api('saveNguoiDung', { data: { HoTen: 'Kế toán 3', TenDangNhap: 'ketoan3', VaiTro: 'KeToan', MatKhauMoi: 'ketoan789' } });
  TOKEN = (await goi({ action: 'login', tenDangNhap: 'ketoan3', password: 'ketoan789' })).token;
  ok(await apiLoi('huyThanhToan', { idPhieu: t1.banGhiQuy.IDPhieu }) === 'KHONG_CO_QUYEN', 'kế toán không huỷ được khoản thu');
  ok(await apiLoi('capNhatHoaDonXuatBan', { idPhieu: x2.idPhieu, soHDDT: '', kyHieuHD: '' }) === 'KHONG_CO_QUYEN', 'kế toán không bỏ được đánh dấu đã xuất hoá đơn');
  ok((await api('getDoiTuongCongNo', { loaiDT: 'KH' })).length > 0, 'kế toán xem được báo cáo đối chiếu');
  TOKEN = tokAdmin;

  await api('deleteNguoiDung', { maNV: ndBC.maNV });

  // --- Công nợ gộp theo mã ---
  const nhom = (await api('getCongNoTheoDoiTac')).phaiThuTheoKH;
  const n1 = nhom.find(k => k.ma === kh1.MaKH), n2 = nhom.find(k => k.ma === kh2.MaKH);
  ok(n1 && n2 && n1.tongNo === 1200 + 900 && n1.soLanNo === 2 && n2.tongNo === 300, 'hai khách trùng tên tách riêng, phiếu ghi tên cũ vẫn gộp đúng mã', nhom);

  // --- Đối chiếu công nợ ---
  const dc = await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: kh1.MaKH, tuNgay: '2026-01-01', denNgay: '2099-12-31' });
  ok(dc.soDuDauKy === 1200 && dc.tongPhatSinh === 1500 && dc.tongThanhToan === 600 && dc.soDuCuoiKy === 2100, 'đối chiếu: đầu 1200 + bán 1500 - trả 600 = 2100', dc);
  ok(dc.dong.length === 2 && dc.dong[0].soDu === 2700 && dc.dong[1].soDu === 2100, 'đối chiếu: số dư chạy đúng thứ tự', dc.dong);
  const cnNCC = await api('getDoiChieuCongNo', { loaiDT: 'NCC', khoa: ncc.MaNCC, tuNgay: '2026-01-01', denNgay: '2099-12-31' });
  ok(cnNCC.soDuDauKy === 1000 && cnNCC.soDuCuoiKy === 3000, 'đối chiếu nhà cung cấp: 1000 + 2000', cnNCC);
  // Tổng dư cuối của mọi đối tác phải bằng tổng công nợ trên tab Công nợ.
  const cnTat = await api('getCongNo');
  for (const [loaiDT, ds] of [['KH', cnTat.phaiThu], ['NCC', cnTat.phaiTra]]) {
    const tongDT = (await api('getDoiTuongCongNo', { loaiDT })).reduce((s, d) => s + Math.max(0, d.conNo), 0);
    const tongKhachLe = loaiDT === 'KH' ? ds.filter(x => !x.maDoiTac && x.doiTac === 'Khách lẻ').reduce((s, x) => s + x.conNo, 0) : 0;
    ok(gan(tongDT + tongKhachLe, ds.reduce((s, x) => s + x.conNo, 0), 1), `tổng công nợ đối chiếu (${loaiDT}) khớp tab Công nợ`, { tongDT, tongKhachLe });
  }

  // --- Nhập xuất tồn + thẻ kho ---
  const tatCa = await api('getNhapXuatTon', { tuNgay: '2000-01-01', denNgay: '2099-12-31' });
  const dsHH = await api('getHangHoaList');
  const lech = dsHH.filter(h => h.Loai === 'HangHoa').filter(h => !gan((tatCa.find(x => x.MaHH === h.MaHH) || { tonCuoi: 0 }).tonCuoi, h.TonKho, 1e-3));
  ok(!lech.length, 'nhập-xuất-tồn toàn thời gian khớp tồn kho của mọi mặt hàng', lech);
  const k1 = (await api('getNhapXuatTon', { tuNgay: '2025-01-01', denNgay: '2025-12-31' })).find(x => x.MaHH === HH);
  const k2 = (await api('getNhapXuatTon', { tuNgay: '2026-01-01', denNgay: '2099-12-31' })).find(x => x.MaHH === HH);
  ok(k1.tonDau === 0 && k1.nhap === 10 && k1.xuat === 4 && k1.tonCuoi === 6 && k1.gtNhap === 1000 && k1.gtXuat === 400 && k1.gtCuoi === 600, 'kỳ 2025 đúng số lượng và giá trị', k1);
  ok(k2.tonDau === k1.tonCuoi && k2.gtDau === k1.gtCuoi && k2.nhap === 10 && k2.xuat === 6 && k2.tonCuoi === 10, 'kỳ sau nối đúng kỳ trước', k2);
  ok(k2.gtDau + k2.gtNhap - k2.gtXuat === k2.gtCuoi && k2.gtCuoi === 10 * 163, 'giá trị: đầu + nhập - xuất = cuối (giá bình quân 162,5 -> 163)', k2);
  const the = await api('getTheKho', { maHH: HH, tuNgay: '2026-01-01', denNgay: '2099-12-31' });
  ok(the.tonDau === 6 && the.dong.length === 3 && the.dong[0].ton === 16 && the.dong[2].ton === 10 && the.tonCuoi === k2.tonCuoi, 'thẻ kho chạy đúng', the);
  ok(await apiLoi('getNhapXuatTon', { tuNgay: '2026-02-01', denNgay: '2026-01-01' }) === 'KHOANG_NGAY_KHONG_HOP_LE', 'ngày đầu sau ngày cuối -> báo lỗi');

  // --- Sổ quỹ theo kỳ ---
  const soDuNay = await api('getSoDuQuy');
  for (const [pt, khoa] of [['TienMat', 'tienMat'], ['ChuyenKhoan', 'chuyenKhoan'], ['The', 'the']]) {
    const sq = await api('getSoQuyKy', { tuNgay: '2000-01-01', denNgay: '2099-12-31', phuongThuc: pt });
    ok(gan(sq.soDuCuoiKy, soDuNay[khoa].soDu, 1), `sổ quỹ ${pt}: tồn cuối khớp số dư trên tab Sổ quỹ`, { sq: sq.soDuCuoiKy, tab: soDuNay[khoa].soDu });
  }
  const sqDau = await api('getSoQuyKy', { tuNgay: '2000-01-01', denNgay: '2026-09-05' });
  const sqSau = await api('getSoQuyKy', { tuNgay: '2026-09-06', denNgay: '2099-12-31' });
  ok(sqDau.soDuCuoiKy === sqSau.soDuDauKy && sqSau.dong.length && sqSau.dong[sqSau.dong.length - 1].soDu === sqSau.soDuCuoiKy, 'sổ quỹ: kỳ sau nối đúng kỳ trước', { a: sqDau.soDuCuoiKy, b: sqSau.soDuDauKy });
  ok(sqSau.dong.every((d, i) => !i || d.Ngay >= sqSau.dong[i - 1].Ngay), 'sổ quỹ xếp theo ngày tăng dần');

  // --- Huỷ thanh toán ---
  await api('huyThanhToan', { idPhieu: t1.banGhiQuy.IDPhieu });
  let p2 = (await api('getXuatBanList')).find(p => p.IDPhieu === x2.idPhieu);
  ok(p2.DaThu === 0 && gan((await api('getSoDuQuy')).tienMat.soDu, quyTruoc.tienMat.soDu), 'huỷ khoản thu -> "đã thu" về 0, số dư quỹ về như trước', p2);
  ok(await apiLoi('huyThanhToan', { idPhieu: t1.banGhiQuy.IDPhieu }) === 'KHONG_TIM_THAY', 'huỷ lần hai -> không trừ tiếp');
  const tay = await api('saveThuChi', { data: { Loai: 'Thu', Ngay: '2026-09-06', NhomMuc: 'ThuKhac', SoTien: 10, PhuongThuc: 'TienMat' } });
  const idTay = tay.IDPhieu || (tay.banGhi && tay.banGhi.IDPhieu) || (await api('getSoQuyList', {})).find(r => r.NguonGoc === 'TuDo' && r.SoTien === 10).IDPhieu;
  ok(await apiLoi('huyThanhToan', { idPhieu: idTay }) === 'KHONG_PHAI_THANH_TOAN_PHIEU', 'khoản nhập tay không huỷ bằng chức năng này');
  await api('xoaThuChi', { idPhieu: idTay });

  // --- Khoản mồ côi (phiếu bị xoá từ trước bản vá) ---
  await mig('migrate.insert', { table: 'SoQuy', rows: [{ IDPhieu: 'SQ_MOCOI', Ngay: '2026-03-01', Loai: 'Thu', NhomMuc: 'BanHang', SoTien: 999, PhuongThuc: 'TienMat', NguonGoc: 'XuatBan:PHIEUDAXOA', MoTa: '', NguoiTao: 'admin', Timestamp: '2026-03-01 08:00:00' }] });
  const moCoi = (await api('getSoQuyList', {})).find(r => r.IDPhieu === 'SQ_MOCOI');
  ok(moCoi && moCoi.MoCoi === true, 'khoản của phiếu đã xoá được đánh dấu', moCoi);
  ok((await api('huyThanhToan', { idPhieu: 'SQ_MOCOI' })).huy, 'huỷ được khoản mồ côi');

  // --- Dọn dẹp ---
  for (const id of [x3.idPhieu, x2.idPhieu, x1.idPhieu]) await donVaXoa('xoaPhieuXuat', id);
  for (const id of [nk2.idPhieu, nk1.idPhieu]) await donVaXoa('xoaPhieuNhap', id);
  await api('deleteHangHoa', { maHH: HH });
  for (const k of [kh1, kh2]) await api('deleteKhachHang', { maKH: k.MaKH });
  await api('deleteNhaCungCap', { maNCC: ncc.MaNCC });
  ok(!(await api('getHangHoaList')).some(h => h.MaHH === HH), 'dọn dẹp mục 17');
}

const cors = await fetch(API + '/', { method: 'POST', body: JSON.stringify({ action: 'pingPhien', token: TOKEN }), headers: { Origin: 'https://trang-la.com' } });
ok(!cors.headers.get('access-control-allow-origin'), 'trang web lạ không được phép gọi API (CORS)');
const cors2 = await fetch(API + '/', { method: 'POST', body: '{}', headers: { Origin: 'http://localhost:8000' } });
ok(cors2.headers.get('access-control-allow-origin') === 'http://localhost:8000', 'đúng tên miền được phép');

console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
