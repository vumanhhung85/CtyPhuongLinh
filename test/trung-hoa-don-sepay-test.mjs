// Kiểm thử máy chủ: nhập bảng kê không ghi trùng phiếu đã có, SePay khớp theo số chứng từ, tiền lẻ. Cần D1 MỚI (bash test/dev.sh start).
import { createHash } from 'node:crypto';
const API = process.env.API || 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 700) : ''); } };
const goi = async (body, path = '/') => (await fetch(API + path, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } })).json();
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
const b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
await mig('migrate.initSchema');
await mig('migrate.insert', { table: 'Config', rows: [{ Key: 'SePayWebhookSecret', Value: 'bi-mat' }, { Key: 'SoDuTienMatDauKy', Value: 1000000 }] });
await mig('migrate.insert', { table: 'NguoiDung', rows: [{ MaNV: 'NV1', HoTen: 'Admin', TenDangNhap: 'admin', MatKhauHash: b64('phuonglinh2026'), VaiTro: 'Admin', TrangThai: 'Active' }, { MaNV: 'NV2', HoTen: 'KT', TenDangNhap: 'ketoan', MatKhauHash: b64('matkhau1'), VaiTro: 'KeToan', TrangThai: 'Active' }] });
await mig('migrate.insert', { table: 'HangHoa', rows: [{ MaHH: 'A', TenHH: 'Hàng A', Loai: 'HangHoa', DVT: 'Cái' }, { MaHH: 'DV', TenHH: 'Công', Loai: 'DichVu', DVT: 'lần' }] });
await mig('migrate.insert', { table: 'KhachHang', rows: [{ MaKH: 'K1', TenKH: 'Khách Một', MST: '0312345678' }, { MaKH: 'K2', TenKH: 'Khách Hai' }, { MaKH: 'K3', TenKH: 'Khách Ba' }] });
await mig('migrate.insert', { table: 'NhaCungCap', rows: [{ MaNCC: 'N1', TenNCC: 'NCC Một' }] });
TOKEN = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const TEN = { K1: 'Khách Một', K2: 'Khách Hai', K3: 'Khách Ba' }, dv = (gia, thue = '0') => [{ MaHH: 'DV', SoLuong: 1, DonGia: gia, ThueSuat: thue }];
const ban = (Ngay, kh, gia, them = {}) => api('saveXuatBan', { data: { Ngay, MaKH: kh, TenKH: TEN[kh] || '', items: dv(gia), ...them } });
const xb = async id => (await api('getXuatBanList')).find(p => p.IDPhieu === id);
const no = (khoa, loaiDT = 'KH') => api('getThongTinNo', { loaiDT, khoa });
await api('saveNhapKho', { data: { Ngay: '2026-01-02', MaNCC: 'N1', TenNCC: 'NCC Một', items: [{ MaHH: 'A', SoLuong: 1000, DonGia: 100, ThueSuat: '0' }] } });
const ton = async () => (await api('getHangHoaList')).find(h => h.MaHH === 'A').TonKho;
const soPhieu = async () => (await api('getXuatBanList')).length;
const banA = (MaKH, them = {}) => api('saveXuatBan', { data: { Ngay: '2026-10-10', MaKH, TenKH: TEN[MaKH] || '', items: [{ MaHH: 'A', SoLuong: 10, DonGia: 500, ThueSuat: '8' }], ...them } });
const hd = (soHD, mst, them = {}) => ({ loai: 'xuat', soHD, mst, ngay: '2026-10-10', tenDoiTac: 'Khách trên hoá đơn', items: [{ tenHang: 'Hàng A', dvt: 'Cái', soLuong: 10, donGia: 500, thueSuat: '8', loaiHangHoa: 'HangHoa' }], ...them });
const nhap = (...invoices) => api('importChiTietBKMVBR', { invoices });
const ganHD = (loai, id, so) => api({ xuat: 'capNhatHoaDonXuatBan', sc: 'capNhatHoaDonSuaChua', gc: 'capNhatHoaDonGiaCong' }[loai], { idPhieu: id, soHDDT: so, kyHieuHD: '1C26TPL' });

console.log('1. Nhập bảng kê khi phiếu bán đã gắn số hoá đơn');
{
  const p1 = await banA('K1'); await ganHD('xuat', p1.idPhieu, '101');
  const t0 = await ton(), n0 = await soPhieu();
  let r = await nhap(hd('00000101', '0312345678'));
  ok(r.thanhCong === 0 && r.daTonTai === 1 && await ton() === t0 && await soPhieu() === n0, 'ô MST trên phiếu trống, danh mục có MST -> nhận ra, không trừ kho lần 2', r);
  const p2 = await banA('K2'); await ganHD('xuat', p2.idPhieu, '102'); const t1 = await ton();
  r = await nhap(hd('102', '0399999999'));
  ok(r.thanhCong === 0 && r.daTonTai === 1 && await ton() === t1, 'khách không có MST ở đâu cả nhưng tiền khớp -> là hoá đơn đã có', r);
  const p3 = await banA('K2'); await ganHD('xuat', p3.idPhieu, '103'); const t2 = await ton();
  r = await nhap(hd('103', '0399999999', { items: [{ tenHang: 'Hàng A', dvt: 'Cái', soLuong: 7, donGia: 900, thueSuat: '8' }] }));
  ok(r.thanhCong === 0 && r.daTonTai === 0 && /^NGHI_TRUNG/.test(r.loi[0].error) && r.loi[0].error.includes(p3.phieu.SoCT) && await ton() === t2, 'không rõ MST, tiền khác -> không tự ghi, chỉ rõ phiếu cần xem', r.loi);
  r = await nhap(hd('101', '0388888888'));
  ok(r.thanhCong === 1, 'cùng số nhưng khách khác hẳn MST -> vẫn nhập', r);
  r = await nhap(hd('101', '0312345678', { ngay: '2025-10-10' }));
  ok(r.thanhCong === 1, 'cùng số, cùng khách nhưng khác năm -> vẫn nhập', r);
  const p4 = await banA('K1', { MSTKhachHang: '0377777777' }); await ganHD('xuat', p4.idPhieu, '104');
  r = await nhap(hd('104', '0377777777'), hd('0104', '0312345678'));
  ok(r.thanhCong === 0 && r.daTonTai === 2, 'MST trên phiếu khác MST danh mục -> so được theo cả hai', r);
  r = await nhap(hd('105', '0312345678')); ok(r.thanhCong === 1, 'hoá đơn mới hoàn toàn vẫn nhập bình thường', r);
  r = await nhap(hd('105', '0312345678')); ok(r.daTonTai === 1, 'nhập lại lần 2 -> bỏ qua');
}
console.log('2. Phiếu sửa chữa, nhận gia công đã xuất hoá đơn');
{
  const s = await api('saveSuaChua', { data: { Ngay: '2026-10-11', MaKH: 'K1', TenKH: 'Khách Một', ThietBi: 'Máy in', TienCong: 5000, TienCongThueSuat: '8', items: [] } }); await ganHD('sc', s.idPhieu, '201');
  const g = await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: '2026-10-11', MaDoiTac: 'K1', TenDoiTac: 'Khách Một', MoTaCongViec: 'In', ChiPhiGiaCong: 5000, ThueSuatGiaCong: '8', items: [] } }); await ganHD('gc', g.idPhieu, '202');
  const s2 = await api('saveSuaChua', { data: { Ngay: '2026-10-11', TenKH: 'Anh Ba', ThietBi: 'Máy in', TienCong: 5000, TienCongThueSuat: '8', items: [] } }); await ganHD('sc', s2.idPhieu, '203');
  const n0 = await soPhieu(), r = await nhap(hd('201', '0312345678'), hd('202', '0312345678'), hd('203', '0366666666'));
  ok(r.thanhCong === 0 && r.daTonTai === 2 && r.loi.length === 1 && /^NGHI_TRUNG/.test(r.loi[0].error) && await soPhieu() === n0, 'không tạo thêm phiếu bán cho hoá đơn của phiếu sửa chữa / gia công', r);
}
console.log('3. SePay khớp theo số chứng từ');
{
  let id = 500; const wh = (content, transferAmount) => goi({ id: ++id, content, transferType: 'in', transferAmount }, '/webhook/sepay?secret=bi-mat').then(r => r.ketQua || r);
  const p = (await ban('2026-10-20', 'K1', 100000)).phieu, so = p.SoCT, lien = so.replace('-', '');
  let r = await wh(`CK ${so} cam on`, 10000); ok(r.khop && r.idPhieu === p.IDPhieu, `"${so}" -> khớp`, r);
  r = await wh(`MBVCB.123456.${lien}.CT tu 0123456789`, 10000); ok(r.khop && r.idPhieu === p.IDPhieu, `"${lien}" (ngân hàng bỏ gạch) -> khớp`, r);
  r = await wh(`tra tien ${lien.toLowerCase()} 20102026`, 10000); ok(r.khop, 'chữ thường, sau số chứng từ có ngày tháng -> vẫn khớp', r);
  ok((await xb(p.IDPhieu)).DaThu === 30000, 'đã thu đúng 30.000');
  r = await wh(`${lien}99887766`, 1000); ok(!r.khop, 'dính liền dãy số khác -> không đoán', r);
  r = await wh(so, 70002); ok(!r.khop && (await xb(p.IDPhieu)).DaThu === 30000, 'tiền nhiều hơn số còn nợ -> để đối chiếu tay', r);
  const p2 = (await ban('2026-10-20', 'K2', 100000)).phieu;
  r = await wh(`${so} ${p2.SoCT}`, 1000); ok(!r.khop, 'ghi hai số chứng từ -> không tự chọn một', r);
  r = await wh('XB26-9999', 1000); ok(!r.khop, 'số không có thật -> không khớp', r);
  r = await wh(`x ${p2.IDPhieu} y`, 100000); ok(r.khop && r.idPhieu === p2.IDPhieu, 'mã dài trong mã QR vẫn khớp như cũ', r);
  r = await wh(so, 70000); ok(r.khop && (await no('K1')).phieu.every(x => x.idPhieu !== p.IDPhieu), 'trả nốt đúng số còn nợ -> hết nợ', r);
  const s = (await api('getSuaChuaList')).find(x => x.TenKH === 'Anh Ba'); r = await wh('Tra tien sua may ' + s.SoCT.replace('-', ' '), 5400); ok(r.khop && r.idPhieu === s.IDPhieu, 'phiếu sửa chữa SC… cũng khớp', r);
}
console.log('4. Đơn giá lẻ không sinh tiền thừa');
{
  const x = await api('saveXuatBan', { data: { Ngay: '2026-10-21', MaKH: 'K3', TenKH: 'Khách Ba', items: [{ MaHH: 'A', SoLuong: 21, DonGia: 100004 / 21, ThueSuat: '0' }] } });
  ok(x.phieu.TongTien === 100004, 'tổng ra đúng số nguyên', x.phieu.TongTien);
}
console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
