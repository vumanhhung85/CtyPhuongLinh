// Kiểm thử Trả hàng + Khoá sổ trên Worker thật. Cần D1 MỚI: bash test/dev.sh start && node test/tra-hang-khoa-so-test.mjs
// Phần cuối chạy ngẫu nhiên nhiều thao tác rồi so chéo mọi con số (đổi hạt giống: HAT=123 node ...).
import { createHash } from 'node:crypto';
const API = process.env.API || 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 600) : ''); } };
const gan = (a, b, e = 0.5) => Math.abs(Number(a) - Number(b)) <= e;
const goi = async (body, path = '/') => (await fetch(API + path, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } })).json();
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
async function apiLoi(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); return r.success ? '' : r.error; }
const lui = n => new Date(Date.now() + 7 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ngayKhac = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const HOMNAY = lui(0);

await mig('migrate.initSchema');
const b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
await mig('migrate.insert', { table: 'Config', rows: [{ Key: 'SePayWebhookSecret', Value: 'bi-mat' }, { Key: 'SoDuTienMatDauKy', Value: 5000000 }] });
await mig('migrate.insert', { table: 'NguoiDung', rows: [
  { MaNV: 'NV1', HoTen: 'Admin', TenDangNhap: 'admin', MatKhauHash: b64('phuonglinh2026'), VaiTro: 'Admin', TrangThai: 'Active' },
  { MaNV: 'NV2', HoTen: 'Bán hàng', TenDangNhap: 'banhang', MatKhauHash: b64('matkhau1'), VaiTro: 'BanHang', TrangThai: 'Active' }] });
await mig('migrate.insert', { table: 'HangHoa', rows: [
  { MaHH: 'A', TenHH: 'Hàng A', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 300 }, { MaHH: 'CAP', TenHH: 'Cáp', Loai: 'HangHoa', DVT: 'Mét', DVTNhap: 'Cuộn', HeSoQuyDoi: 100, GiaBan: 10 },
  { MaHH: 'DV', TenHH: 'Công lắp', Loai: 'DichVu', DVT: 'lần' }, { MaHH: 'Z', TenHH: 'Hàng Z', Loai: 'HangHoa', DVT: 'Cái' }] });
await mig('migrate.insert', { table: 'KhachHang', rows: [{ MaKH: 'K1', TenKH: 'Khách Một', MST: '0312345678' }, { MaKH: 'K2', TenKH: 'Khách Hai' }] });
await mig('migrate.insert', { table: 'NhaCungCap', rows: [{ MaNCC: 'N1', TenNCC: 'Nhà cung cấp Một', MST: '0301234567' }] });
const dangNhap = async (u, p) => (await goi({ action: 'login', tenDangNhap: u, password: p })).token;
TOKEN = await dangNhap('admin', 'phuonglinh2026');

const hang = async ma => (await api('getHangHoaList')).find(h => h.MaHH === ma);
const phieu = async (bang, id) => (await api(bang === 'XB' ? 'getXuatBanList' : 'getNhapKhoList')).find(p => p.IDPhieu === id);
const nhap = (Ngay, items, them = {}) => api('saveNhapKho', { data: { Ngay, MaNCC: 'N1', TenNCC: 'Nhà cung cấp Một', items, ...them } });
const ban = (Ngay, items, them = {}) => api('saveXuatBan', { data: { Ngay, MaKH: 'K1', TenKH: 'Khách Một', items, ...them } });
const d = (MaHH, SoLuong, DonGia, ThueSuat = '0', them = {}) => ({ MaHH, SoLuong, DonGia, ThueSuat, ...them });
const deTra = (loai, id) => api('getPhieuDeTra', { loai, idPhieu: id });
async function tra(loai, id, sls, them = {}) { // sls: số lượng trả theo thứ tự dòng của phiếu gốc
  const g = await deTra(loai, id);
  return { Loai: loai, IDPhieuGoc: id, items: g.items.map((x, i) => ({ IDCT: x.ID, SoLuong: sls[i] || 0 })), ...them };
}
const luuTra = async (...a) => api('saveTraHang', { data: await tra(...a) });
const loiTra = async (...a) => apiLoi('saveTraHang', { data: await tra(...a) });

console.log('1. Khách trả hàng: tồn, giá vốn, công nợ, doanh thu');
const D1 = lui(60), D2 = lui(50), D3 = lui(40), D4 = lui(30);
const nk1 = await nhap(D1, [d('A', 10, 100)]);
const xb1 = await ban(D2, [d('A', 4, 300, '10'), d('DV', 1, 500, '8')]); // 1200 + 120 + 500 + 40 = 1860
await nhap(D3, [d('A', 10, 200)]); // tồn 16, giá (6*100+10*200)/16 = 162,5
ok((await hang('A')).TonKho === 16 && (await hang('A')).GiaVonTB === 163, 'chuẩn bị: tồn 16, giá vốn 163', await hang('A'));
ok(/^TRA_QUA_SO_LUONG/.test(await loiTra('TraBan', xb1.idPhieu, [5])), 'trả quá số đã bán bị chặn');
ok(/^NGAY_KHONG_HOP_LE/.test(await loiTra('TraBan', xb1.idPhieu, [1], { Ngay: D1 })), 'ngày trả trước ngày bán bị chặn');
ok(await loiTra('TraBan', xb1.idPhieu, []) === 'KHONG_CO_HANG_HOA', 'không nhập số lượng bị chặn');
ok(await apiLoi('saveTraHang', { data: { Loai: 'constructor', IDPhieuGoc: xb1.idPhieu, items: [] } }) === 'LOAI_KHONG_HOP_LE', 'loại lạ bị chặn');
const t1 = await luuTra('TraBan', xb1.idPhieu, [2], { Ngay: D4, LyDo: 'Lỗi' });
ok(t1.phieu.TongTien === 660 && t1.phieu.TongTienThue === 60, 'trả 2 cái: 600 + thuế 60', t1.phieu);
let a = await hang('A');
ok(a.TonKho === 18 && a.GiaVonTB === Math.round((16 * 162.5 + 2 * 100) / 18), 'hàng vào lại theo giá vốn lúc bán (100)', a);
let p = await phieu('XB', xb1.idPhieu);
ok(p.TienTraLai === 660 && t1.phieuGoc.TienTraLai === 660, 'phiếu gốc ghi tiền hàng trả 660', p);
let cn = (await api('getCongNo')).phaiThu.find(x => x.idPhieu === xb1.idPhieu);
ok(cn.conNo === 1200 && cn.tongTien - cn.daNhan === cn.conNo, 'còn nợ 1860 - 660 = 1200', cn);
let bcBan = await api('getBaoCaoDoanhThu', { tuNgay: D2, denNgay: D2 }), bcTra = await api('getBaoCaoDoanhThu', { tuNgay: D4, denNgay: D4 }), bcCa = await api('getBaoCaoDoanhThu', { tuNgay: D1, denNgay: HOMNAY });
ok(bcBan.doanhThu === 1700 && bcBan.giaVonBanHang === 400 && bcBan.hangBanTraLai === 0, 'ngày bán: doanh thu giữ nguyên', bcBan);
ok(bcTra.doanhThu === -600 && bcTra.giaVonBanHang === -200 && bcTra.thueDauRa === -60 && bcTra.hangBanTraLai === 600 && bcTra.soPhieuXuat === 0, 'ngày trả: ghi giảm doanh thu, giá vốn, thuế', bcTra);
ok(bcCa.doanhThu === 1100 && bcCa.loiNhuanGop === 1100 - 200 && bcCa.topBanChay.find(x => x.ten === 'Hàng A').soLuong === 2 && bcCa.topKhachHang[0].soLanMua === 1, 'cả kỳ: doanh thu thuần 1100, lãi gộp 900', bcCa);
ok(/^PHIEU_CO_TRA_HANG/.test(await apiLoi('xoaPhieuXuat', { idPhieu: xb1.idPhieu })) && /^PHIEU_CO_TRA_HANG/.test(await apiLoi('suaPhieuXuat', { idPhieu: xb1.idPhieu, data: { items: [d('A', 1, 1)] } })), 'phiếu gốc có hàng trả thì không xoá, không sửa được');

console.log('2. Hoàn tiền');
await api('capNhatDaThuKH', { idPhieu: xb1.idPhieu, soTien: 1200, phuongThuc: 'TienMat' });
ok(/^KHONG_CO_TIEN_HOAN/.test(await apiLoi('hoanTienTraHang', { loai: 'TraBan', idPhieu: xb1.idPhieu, soTien: 1, phuongThuc: 'TienMat' })), 'chưa dư tiền thì không hoàn được');
const t2 = await luuTra('TraBan', xb1.idPhieu, [2], { Ngay: D4 }); // trả nốt 2 cái: 660 -> dư 660
let hoan = (await api('getCongNo')).hoanKhach.find(x => x.idPhieu === xb1.idPhieu);
ok(hoan && hoan.canHoan === 660, 'tab Công nợ báo phải hoàn khách 660', hoan);
ok(/^HOAN_QUA_SO_TIEN/.test(await apiLoi('hoanTienTraHang', { loai: 'TraBan', idPhieu: xb1.idPhieu, soTien: 661, phuongThuc: 'TienMat' })), 'hoàn quá số dư bị chặn');
const quyTruoc = (await api('getSoDuQuy')).tienMat.soDu;
const haiLan = await Promise.all([1, 2, 3].map(() => goi({ action: 'hoanTienTraHang', token: TOKEN, loai: 'TraBan', idPhieu: xb1.idPhieu, soTien: 660, phuongThuc: 'TienMat' })));
ok(haiLan.filter(r => r.success).length === 1 && (await api('getSoDuQuy')).tienMat.soDu === quyTruoc - 660, 'bấm hoàn 3 lần cùng lúc chỉ ghi 1 lần', haiLan);
p = await phieu('XB', xb1.idPhieu);
ok(p.DaThu === 540 && p.TongTien - p.TienTraLai - p.DaThu === 0, 'sau hoàn: đã thu thuần 540, hết nợ', p);
const dc = await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: 'K1', tuNgay: D1, denNgay: HOMNAY });
ok(dc.soDuCuoiKy === 0 && dc.tongPhatSinh === 540 && dc.tongThanhToan === 540 && dc.dong.length === 5, 'biên bản đối chiếu có dòng trả hàng, dòng hoàn tiền, dư cuối 0', dc);
ok(/^PHIEU_DA_HOAN_TIEN/.test(await apiLoi('xoaTraHang', { idPhieu: t2.idPhieu })), 'đã hoàn tiền thì chưa xoá được phiếu trả');
const quyXB = (await api('getSoQuyList')).filter(q => q.NguonGoc === 'XuatBan:' + xb1.idPhieu);
const dongThu = quyXB.find(q => q.Loai === 'Thu'), dongHoan = quyXB.find(q => q.Loai === 'Chi');
ok(/^PHIEU_DA_HOAN_TIEN/.test(await apiLoi('huyThanhToan', { idPhieu: dongThu.IDPhieu })), 'không huỷ khoản thu khi đã hoàn tiền từ khoản đó');
await api('huyThanhToan', { idPhieu: dongHoan.IDPhieu });
ok((await phieu('XB', xb1.idPhieu)).DaThu === 1200, 'huỷ khoản hoàn -> đã thu về 1200');
await api('xoaTraHang', { idPhieu: t2.idPhieu });
p = await phieu('XB', xb1.idPhieu); a = await hang('A');
ok(p.TienTraLai === 660 && a.TonKho === 18, 'xoá phiếu trả lần 2: tồn và công nợ về như trước', { p, a });

console.log('3. Trả nhiều lần không lệch 1 đồng');
const xb2 = await ban(D3, [d('A', 3, 333, '8')]); // 999 + thuế 80
for (let i = 0; i < 3; i++) await luuTra('TraBan', xb2.idPhieu, [1], { Ngay: D4 });
p = await phieu('XB', xb2.idPhieu);
ok(p.TongTien === 1079 && p.TienTraLai === 1079, 'trả 3 lần x 1 cái cộng đúng bằng tổng phiếu', p);
ok(/^TRA_QUA_SO_LUONG/.test(await loiTra('TraBan', xb2.idPhieu, [1])), 'hết số lượng thì không trả thêm được');
const xbS = await ban(D3, [d('A', 1, 100)]);
const sBody = await tra('TraBan', xbS.idPhieu, [1], { Ngay: D4 });
const cungLuc = await Promise.all([1, 2, 3, 4].map(() => goi({ action: 'saveTraHang', token: TOKEN, data: sBody })));
ok(cungLuc.filter(r => r.success).length === 1 && (await phieu('XB', xbS.idPhieu)).TienTraLai === 100, 'bấm lưu phiếu trả 4 lần cùng lúc chỉ ghi 1 lần', cungLuc.map(r => r.error));
ok((await api('getDashboard')).soHoaDonChuaXuat === 1, 'phiếu bị trả hết không còn nhắc xuất hoá đơn (còn xb1)', (await api('getDashboard')).soHoaDonChuaXuat);

console.log('4. Trả hàng nhà cung cấp');
let z0;
await nhap(D1, [d('Z', 10, 100)]); z0 = await hang('Z');
const nkZ = await nhap(D3, [d('Z', 5, 400, '10')]);
ok((await hang('Z')).GiaVonTB === 200, 'nhập thêm giá cao: giá vốn 200');
const tz = await luuTra('TraMua', nkZ.idPhieu, [5], { Ngay: D4 });
let z = await hang('Z');
ok(z.TonKho === z0.TonKho && z.GiaVonTB === z0.GiaVonTB && tz.phieu.TongTien === 2200, 'nhập rồi trả hết: tồn và giá vốn về đúng như trước khi nhập', z);
ok(!(await api('getCongNo')).phaiTra.some(x => x.idPhieu === nkZ.idPhieu), 'hết nợ nhà cung cấp phiếu đó');
const nkZ2 = await nhap(D3, [d('Z', 4, 100)]);
await api('capNhatDaTraNCC', { idPhieu: nkZ2.idPhieu, soTien: 400, phuongThuc: 'ChuyenKhoan' });
await luuTra('TraMua', nkZ2.idPhieu, [1], { Ngay: D4 });
await api('hoanTienTraHang', { loai: 'TraMua', idPhieu: nkZ2.idPhieu, soTien: 100, phuongThuc: 'ChuyenKhoan' });
ok((await phieu('NK', nkZ2.idPhieu)).DaTra === 300 && (await api('getSoDuQuy')).chuyenKhoan.soDu === -300, 'nhà cung cấp hoàn 100: ghi Thu, đã trả còn 300');
ok((await api('getDoiChieuCongNo', { loaiDT: 'NCC', khoa: 'N1', tuNgay: D1, denNgay: HOMNAY })).soDuCuoiKy === (await api('getCongNo')).phaiTra.reduce((s, x) => s + x.conNo, 0), 'đối chiếu nhà cung cấp khớp tab Công nợ');
const conZ = (await hang('Z')).TonKho;
await ban(D4, [d('Z', conZ - 1, 500)]);
ok(/^KHONG_DU_TON_KHO/.test(await loiTra('TraMua', nkZ2.idPhieu, [3])), 'hàng đã bán hết thì không trả nhà cung cấp được');

console.log('5. Đơn vị Cuộn / Mét, sửa đơn vị dòng cũ');
const nkC = await nhap(D1, [d('CAP', 2, 500000, '0', { DonViDaChon: 'nhap', DVT: 'Cuộn' })]);
const xbC = await ban(D2, [d('CAP', 1, 800000, '0', { DonViDaChon: 'nhap', DVT: 'Cuộn' })]);
await luuTra('TraBan', xbC.idPhieu, [0.3], { Ngay: D4 });
let c = await hang('CAP');
ok(c.TonKho === 130 && c.GiaVonTB === 5000, 'trả 0,3 cuộn = 30 mét', c);
ok((await phieu('XB', xbC.idPhieu)).TienTraLai === 240000, 'tiền trả 240.000');
const dv = await api('getDongTheoDonVi', { maHH: 'CAP' });
await api('apDungDonViDongCu', { maHH: 'CAP', dong: dv.dong.map(x => ({ Bang: x.Bang, ID: x.ID, DonVi: 'goc' })) });
c = await hang('CAP');
ok(gan(c.TonKho, 2 - 1 + 0.3, 1e-6) && c.GiaVonTB === 500000, 'đổi đơn vị dòng gốc thì dòng trả đi theo', c);
await api('apDungDonViDongCu', { maHH: 'CAP', dong: dv.dong.map(x => ({ Bang: x.Bang, ID: x.ID, DonVi: 'nhap' })) });
c = await hang('CAP');
ok(c.TonKho === 130 && c.GiaVonTB === 5000, 'đổi ngược lại về đúng', c);

console.log('6. Hoá đơn trả hàng không bị nhập trùng từ bảng kê');
const tC = (await api('getTraHangList')).find(t => t.IDPhieuGoc === xbC.idPhieu);
await api('capNhatHoaDonTraHang', { idPhieu: tC.IDPhieu, soHD: '0000088', kyHieuHD: '1C26TPL' });
for (const loai of ['xuat', 'nhap']) {
  const r = await api('importChiTietBKMVBR', { invoices: [{ loai, soHD: '88', ngay: D4, mst: '0312345678', tenDoiTac: 'Khách Một', items: [{ tenHang: 'Cáp', dvt: 'Cuộn', soLuong: -0.3, donGia: 800000, thueSuat: '0', loaiHangHoa: 'HangHoa' }] }] });
  ok(r.thanhCong === 0 && r.daTonTai === 1, `bảng kê ${loai}: hoá đơn 88 nhận ra là của phiếu trả hàng`, r);
}
ok((await api('timPhieuDeTra', { loai: 'TraBan', tuKhoa: 'khach mot' })).length >= 2 && !(await api('timPhieuDeTra', { loai: 'TraBan', tuKhoa: '' })).some(x => x.IDPhieu === xb2.idPhieu), 'tìm phiếu gốc không dấu; phiếu đã trả hết không hiện');

console.log('7. Phân quyền');
const tokAdmin = TOKEN; TOKEN = await dangNhap('banhang', 'matkhau1');
for (const [act, x] of [['xoaTraHang', { idPhieu: t1.idPhieu }], ['khoaSo', { ngay: D4 }], ['moKhoaSo', { ngay: '', lyDo: 'thử nghiệm' }]]) ok(await apiLoi(act, x) === 'KHONG_CO_QUYEN', `nhân viên không gọi được ${act}`);
ok((await api('getKhoaSo')).ngayKhoa === '', 'nhân viên xem được trạng thái khoá');
TOKEN = tokAdmin;

console.log('8. Khoá sổ: mọi đường ghi vào kỳ đã khoá đều bị chặn');
ok(/^NGAY_KHONG_HOP_LE/.test(await apiLoi('khoaSo', { ngay: HOMNAY })) && /^NGAY_KHONG_HOP_LE/.test(await apiLoi('khoaSo', { ngay: '31/12/2026' })), 'không khoá hôm nay, không nhận ngày sai dạng');
const scCu = await api('saveSuaChua', { data: { Ngay: D3, MaKH: 'K1', TenKH: 'Khách Một', ThietBi: 'Máy in', TienCong: 100, items: [d('A', 1, 50)] } });
const gcCu = await api('saveGiaCong', { data: { Loai: 'ThueNgoaiGiaCong', Ngay: D3, MaDoiTac: 'N1', TenDoiTac: 'Nhà cung cấp Một', ChiPhiGiaCong: 700, items: [d('A', 1, 0)] } });
const kkCu = await api('saveKiemKe', { data: { Loai: 'TonDauKy', Ngay: D3, items: [{ MaHH: 'A', SoLuong: 1, DonGia: 100 }] } });
const tcCu = await api('saveThuChi', { data: { Loai: 'Chi', Ngay: D3, NhomMuc: 'DienNuoc', SoTien: 50, PhuongThuc: 'ChuyenKhoan' } });
const xbHD = await ban(D3, [d('A', 1, 300)]); await api('capNhatHoaDonXuatBan', { idPhieu: xbHD.idPhieu, soHDDT: '9', kyHieuHD: '1C26' });
const xbKhongHD = await ban(D3, [d('A', 1, 300)]);
await mig('migrate.insert', { table: 'SoQuy', rows: [{ IDPhieu: 'QTAY', Ngay: D3, Loai: 'Thu', NhomMuc: 'BanHang', SoTien: 10, PhuongThuc: 'TienMat', NguonGoc: 'XuatBan:' + xb1.idPhieu, Timestamp: '2026-01-01T00:00:00Z' }] });
const soat = await api('soatKhoaSo', { ngay: D4 });
ok(soat.canhBao.find(x => x.ma === 'dangLam').so === 2 && soat.canhBao.some(x => x.ma === 'chuaHoaDon') && soat.canhBao.some(x => x.ma === 'amQuy'), 'soát: thấy phiếu đang làm, chưa hoá đơn, quỹ âm', soat.canhBao.map(x => [x.ma, x.so]));
const truocKhoa = { bc: await api('getBaoCaoDoanhThu', { tuNgay: D1, denNgay: D4 }), nxt: await api('getNhapXuatTon', { tuNgay: D1, denNgay: D4 }) };
const kh = await api('khoaSo', { ngay: D4 });
ok(kh.ngayKhoa === D4 && kh.lichSu[0].ThaoTac === 'Khoa' && kh.lichSu[0].PhaiThu === soat.soDu.PhaiThu, 'khoá được, có chụp số dư', kh.lichSu[0]);
ok(/^DA_KHOA_ROI/.test(await apiLoi('khoaSo', { ngay: D3 })), 'khoá lùi ngày bị chặn');
const K = /^DA_KHOA_SO/, M = ngayKhac(D4, 1);
const chan = {
  saveNhapKho: { data: { Ngay: D4, items: [d('A', 1, 1)] } }, saveXuatBan: { data: { Ngay: D3, items: [d('A', 1, 1)] } },
  saveSuaChua: { data: { Ngay: D3, items: [] } }, saveGiaCong: { data: { Ngay: D3, Loai: 'ThueNgoaiGiaCong', items: [] } },
  saveKiemKe: { data: { Loai: 'KiemKe', Ngay: D3, items: [{ MaHH: 'A', SoLuong: 1 }] } }, saveThuChi: { data: { Loai: 'Thu', Ngay: D3, SoTien: 5 } },
  suaPhieuXuat: { idPhieu: xbKhongHD.idPhieu, data: { Ngay: M, items: [d('A', 1, 1)] } }, suaPhieuSuaChua: { idPhieu: scCu.idPhieu, data: { items: [] } }, suaPhieuGiaCong: { idPhieu: gcCu.idPhieu, data: { items: [] } },
  xoaPhieuNhap: { idPhieu: nk1.idPhieu }, xoaPhieuXuat: { idPhieu: xbKhongHD.idPhieu }, xoaPhieuSuaChua: { idPhieu: scCu.idPhieu }, xoaPhieuGiaCong: { idPhieu: gcCu.idPhieu },
  xoaKiemKe: { idPhieu: kkCu.idPhieu }, xoaThuChi: { idPhieu: tcCu.idPhieu }, huyThanhToan: { idPhieu: 'QTAY' }, xoaTraHang: { idPhieu: t1.idPhieu },
  capNhatHoaDonXuatBan: { idPhieu: xbHD.idPhieu, soHDDT: '', kyHieuHD: '' }, capNhatSoDuDauKy: { data: { TienMat: 1 } },
  saveHangHoa: { data: { MaHH: 'A', TenHH: 'Hàng A', Loai: 'DichVu', DVT: 'Cái' } },
  apDungDonViDongCu: { maHH: 'CAP', dong: dv.dong.map(x => ({ Bang: x.Bang, ID: x.ID, DonVi: 'goc' })) }
};
for (const [act, x] of Object.entries(chan)) { const l = await apiLoi(act, x); ok(K.test(l), `${act} bị chặn`, l); }
ok(K.test(await loiTra('TraBan', xb1.idPhieu, [1], { Ngay: D4 })), 'saveTraHang ngày trong kỳ khoá bị chặn');
ok(/^NGAY_KHONG_HOP_LE/.test(await apiLoi('saveXuatBan', { data: { Ngay: '31/12/2030', items: [d('A', 1, 1)] } })), 'ngày sai dạng không lách được khoá');
const imp = await api('importChiTietBKMVBR', { invoices: [D3, M].map((ngay, i) => ({ loai: 'nhap', soHD: '70' + i, ngay, mst: '0301234567', tenDoiTac: 'Nhà cung cấp Một', items: [{ tenHang: 'Hàng A', dvt: 'Cái', soLuong: 1, donGia: 100, thueSuat: '0' }] })) });
ok(imp.thanhCong === 1 && imp.loi.length === 1 && K.test(imp.loi[0].error), 'nhập bảng kê: bỏ hoá đơn trong kỳ khoá, vẫn nhập hoá đơn ngoài kỳ', imp);
const imp2 = await api('importLichSuTuBangKe', { items: [{ loai: 'xuat', Ngay: D3, TenDoiTac: 'X', MST: '1', SoHDDT: '5', TongTien: 9 }] });
ok(imp2.thanhCong === 0 && K.test(imp2.loi[0].error), 'nhập lịch sử vào kỳ khoá bị bỏ qua', imp2);
const bulk = await api('bulkCapNhatHoaDon', { items: [{ sheetType: 'xuat', idPhieu: xbHD.idPhieu, soHDDT: '10' }, { sheetType: 'xuat', idPhieu: xbKhongHD.idPhieu, soHDDT: '11', kyHieuHD: '1C26' }] });
ok(bulk.thanhCong === 1 && bulk.loi.length === 1, 'khớp số hoá đơn: bổ sung số còn thiếu được, đổi số đã có thì không', bulk);

console.log('9. Việc của kỳ mới vẫn làm được trên phiếu kỳ cũ');
await api('capNhatDaThuKH', { idPhieu: xbHD.idPhieu, soTien: 100, phuongThuc: 'TienMat' });
await api('capNhatTrangThaiSuaChua', { idPhieu: scCu.idPhieu, trangThai: 'HoanThanh' });
const tM = await luuTra('TraBan', xbHD.idPhieu, [1], { Ngay: M });
ok(tM.idPhieu, 'khách trả trong kỳ mới hàng đã bán ở kỳ khoá');
await api('tinhLaiTonKho', { maHH: 'A' });
const wh = await goi({ id: 'G1', transferType: 'in', transferAmount: 77, content: 'CK ' + xbKhongHD.idPhieu }, '/webhook/sepay?secret=bi-mat');
ok(wh.success && wh.ketQua.khop, 'tiền SePay báo về vẫn ghi được', wh);
const soSanhKy = async () => {
  const bc = await api('getBaoCaoDoanhThu', { tuNgay: D1, denNgay: D4 }), nxt = await api('getNhapXuatTon', { tuNgay: D1, denNgay: D4 }), kl = await api('kiemLaiKyKhoa');
  return { ok: kl.khop && JSON.stringify([bc, nxt]) === JSON.stringify([truocKhoa.bc, truocKhoa.nxt]), kl, bc };
};
let ss = await soSanhKy();
ok(ss.ok, 'số liệu kỳ đã khoá không đổi một đồng', ss);

console.log('10. Chạy ngẫu nhiên');
let hat = Number(process.env.HAT) || 20261224;
const rnd = () => { hat = (hat * 1103515245 + 12345) & 0x7fffffff; return hat / 0x7fffffff; };
const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1)), chon = arr => arr[ri(0, arr.length - 1)];
const SO_BUOC = Number(process.env.BUOC) || 350;
const dem = {}, loiLa = [];
const thu = async (act, x) => { const r = await goi({ action: act, token: TOKEN, ...x }); const k = r.success ? 'được' : r.error.split(':')[0]; dem[k] = (dem[k] || 0) + 1; if (!r.success && !/^[A-Z_]+(:|$)/.test(r.error)) loiLa.push([act, r.error]); return r; };
const ngayNgau = () => lui(ri(0, 60)), dongNgau = () => Array.from({ length: ri(1, 3) }, () => chon([d('A', ri(1, 6), ri(50, 999), chon(['0', '8', '10'])), d('Z', ri(1, 6), ri(50, 999), '8'), d('CAP', ri(1, 3), ri(1000, 99999), '10', chon([{ DonViDaChon: 'nhap', DVT: 'Cuộn' }, {}])), d('DV', 1, ri(100, 900), '8')]));
async function buoc() {
  const v = rnd();
  if (v < 0.16) return thu('saveNhapKho', { data: { Ngay: ngayNgau(), MaNCC: 'N1', TenNCC: 'Nhà cung cấp Một', items: dongNgau() } });
  if (v < 0.36) return thu('saveXuatBan', { data: { Ngay: ngayNgau(), ...chon([{ MaKH: 'K1', TenKH: 'Khách Một' }, { MaKH: 'K2', TenKH: 'Khách Hai' }]), items: dongNgau() } });
  const xb = await api('getXuatBanList'), nk = await api('getNhapKhoList'), quy = await api('getSoQuyList'), th = await api('getTraHangList');
  if (v < 0.60) {
    const loai = chon(['TraBan', 'TraBan', 'TraMua']), g = chon(loai === 'TraBan' ? xb : nk), ct = await deTra(loai, g.IDPhieu);
    return thu('saveTraHang', { data: { Loai: loai, IDPhieuGoc: g.IDPhieu, Ngay: chon([ngayNgau(), HOMNAY]), items: ct.items.map(x => ({ IDCT: x.ID, SoLuong: chon([0, x.ConTraDuoc, Math.min(1, x.ConTraDuoc), 0.5]) })) } });
  }
  if (v < 0.70) { const g = chon(xb); return thu('capNhatDaThuKH', { idPhieu: g.IDPhieu, soTien: chon([g.TongTien, ri(1, 500)]), phuongThuc: chon(['TienMat', 'ChuyenKhoan']) }); }
  if (v < 0.75) { const g = chon(nk); return thu('capNhatDaTraNCC', { idPhieu: g.IDPhieu, soTien: g.TongTien, phuongThuc: 'TienMat' }); }
  if (v < 0.83) {
    const ds = [...xb.filter(x => x.TienTraLai && x.TongTien - x.TienTraLai - x.DaThu < -0.5).map(x => ['TraBan', x, x.DaThu]), ...nk.filter(x => x.TienTraLai && x.TongTien - x.TienTraLai - x.DaTra < -0.5).map(x => ['TraMua', x, x.DaTra])];
    if (!ds.length) return; const [loai, g, da] = chon(ds); return thu('hoanTienTraHang', { loai, idPhieu: g.IDPhieu, soTien: Math.max(1, Math.round((da + g.TienTraLai - g.TongTien) * chon([1, 0.5]))), phuongThuc: 'TienMat' });
  }
  if (v < 0.88 && quy.length) return thu('huyThanhToan', { idPhieu: chon(quy).IDPhieu });
  if (v < 0.92 && th.length) return thu('xoaTraHang', { idPhieu: chon(th).IDPhieu });
  if (v < 0.95) return thu(...chon([['xoaPhieuXuat', { idPhieu: chon(xb).IDPhieu }], ['xoaPhieuNhap', { idPhieu: chon(nk).IDPhieu }]]));
  if (v < 0.98) return thu('suaPhieuXuat', { idPhieu: chon(xb).IDPhieu, data: { Ngay: ngayNgau(), MaKH: 'K2', TenKH: 'Khách Hai', items: dongNgau() } });
  return thu('tinhLaiTonKho', { maHH: chon(['A', 'Z', 'CAP']) });
}
async function soCheo() {
  const loi = [], hh = await api('getHangHoaList'), nxt = await api('getNhapXuatTon', { tuNgay: '2000-01-01', denNgay: '2099-12-31' });
  hh.filter(h => h.Loai === 'HangHoa').forEach(h => { const n = nxt.find(x => x.MaHH === h.MaHH) || { tonCuoi: 0 }; if (!gan(n.tonCuoi, h.TonKho, 1e-3)) loi.push(['tồn', h.MaHH, n.tonCuoi, h.TonKho]); });
  const xb = await api('getXuatBanList'), nk = await api('getNhapKhoList'), th = await api('getTraHangList'), quy = await api('getSoQuyList');
  for (const [ds, bang, cot, chieu] of [[xb, 'XuatBan', 'DaThu', 'Thu'], [nk, 'NhapKho', 'DaTra', 'Chi']]) for (const x of ds) {
    const t = th.filter(y => y.IDPhieuGoc === x.IDPhieu).reduce((s, y) => s + y.TongTien, 0); if (!gan(t, x.TienTraLai || 0, 0.01)) loi.push(['tiền trả', x.IDPhieu, t, x.TienTraLai]);
    if ((x.TienTraLai || 0) > x.TongTien + 0.01) loi.push(['trả vượt', x.IDPhieu]);
    const q = quy.filter(y => y.NguonGoc === `${bang}:${x.IDPhieu}`).reduce((s, y) => s + (y.Loai === chieu ? 1 : -1) * y.SoTien, 0); if (!gan(q, x[cot] || 0, 0.01) && x.IDPhieu !== xb1.idPhieu) loi.push(['đã thu', x.IDPhieu, q, x[cot]]);
  }
  const cnn = await api('getCongNo'), cong = l => l.reduce((s, x) => s + x.conNo, 0);
  for (const [loaiDT, ds] of [['KH', [...cnn.phaiThu, ...cnn.hoanKhach]], ['NCC', [...cnn.phaiTra, ...cnn.nccHoan]]]) {
    const dt = await api('getDoiTuongCongNo', { loaiDT }); let tongDC = 0;
    for (const x of dt) { const k = await api('getDoiChieuCongNo', { loaiDT, khoa: x.khoa, tuNgay: '2000-01-01', denNgay: '2099-12-31' }); tongDC += k.soDuCuoiKy; if (!gan(k.soDuCuoiKy, x.conNo, 3)) loi.push(['đối chiếu', x.ten, k.soDuCuoiKy, x.conNo]); }
    // Tab Công nợ không liệt kê phiếu thu dư mà không có hàng trả -> cộng thêm phần đó
    const duKhac = loaiDT === 'KH' ? xb.filter(x => !(x.TienTraLai > 0) && x.DaThu > x.TongTien).reduce((s, x) => s + x.TongTien - x.DaThu, 0) : nk.filter(x => !(x.TienTraLai > 0) && x.DaTra > x.TongTien).reduce((s, x) => s + x.TongTien - x.DaTra, 0);
    if (!gan(tongDC, cong(ds) + duKhac, 10)) loi.push(['công nợ', loaiDT, tongDC, cong(ds) + duKhac]);
  }
  const db = await api('getDashboard');
  if (!gan(db.congNoPhaiThu, cong(cnn.phaiThu)) || !gan(db.congNoPhaiTra, cong(cnn.phaiTra))) loi.push(['tổng quan', db.congNoPhaiThu, cong(cnn.phaiThu)]);
  const bc = await api('getBaoCaoDoanhThu', { tuNgay: '2000-01-01', denNgay: '2099-12-31' });
  const dt = xb.reduce((s, x) => s + x.TongTienTruocThue, 0) - th.filter(t => t.Loai === 'TraBan').reduce((s, t) => s + t.TongTienTruocThue, 0);
  if (!gan(bc.doanhThuBanHang, dt, 1)) loi.push(['doanh thu', bc.doanhThuBanHang, dt]);
  return loi;
}
for (let i = 1; i <= SO_BUOC; i++) { await buoc(); if (i % 70 === 0) { const l = await soCheo(); ok(!l.length, `sau ${i} thao tác: tồn, tiền trả, đã thu, đối chiếu, công nợ, tổng quan, doanh thu đều khớp`, l); } }
console.log('   ', JSON.stringify(dem));
ok(!loiLa.length, 'không có lỗi kỹ thuật nào', loiLa.slice(0, 3));
ok((dem.DA_KHOA_SO || 0) > 20 && dem['được'] > 100, 'có thử đủ cả việc được phép và việc bị khoá');
ss = await soSanhKy();
ok(ss.ok, 'sau tất cả: số liệu kỳ đã khoá vẫn không đổi một đồng', ss);

await mig('migrate.insert', { table: 'SoQuy', rows: [{ IDPhieu: 'QLEN', Ngay: D3, Loai: 'Thu', NhomMuc: 'ThuKhac', SoTien: 12, PhuongThuc: 'TienMat', NguonGoc: 'TuDo', Timestamp: '2026-01-01T00:00:00Z' }] });
const lech = await api('kiemLaiKyKhoa');
ok(!lech.khop && lech.dong.find(x => x.ma === 'TienMat').lech === 12, 'chèn lén 1 dòng vào CSDL thì "Kiểm lại" chỉ ra đúng chỗ lệch', lech);

console.log('11. Mở khoá');
ok(/^THIEU_LY_DO/.test(await apiLoi('moKhoaSo', { ngay: '', lyDo: '' })), 'mở khoá phải ghi lý do');
await api('moKhoaSo', { ngay: D3, lyDo: 'Bổ sung phiếu chi sót' });
ok(K.test(await apiLoi('xoaThuChi', { idPhieu: tcCu.idPhieu })), 'mở một phần: trước ngày khoá mới vẫn chặn');
const mo = await api('moKhoaSo', { ngay: '', lyDo: 'Kiểm thử mở hết' });
ok(mo.ngayKhoa === '' && mo.lichSu.length === 3 && mo.lichSu[0].LyDo === 'Kiểm thử mở hết', 'mở hết, lịch sử lưu đủ', mo.lichSu);
await api('xoaThuChi', { idPhieu: tcCu.idPhieu });
await api('khoaSo', { ngay: D4 });
await api('moKhoaSo', { ngay: '', lyDo: 'Thử phát hiện lệch' }); // giả lập ai đó sửa số rồi khoá lại
ok((await api('exportTable', { table: 'TraHang' })).rows.length > 0 && (await api('exportTable', { table: 'KhoaSo' })).rows.length === 5, 'xuất Excel có bảng trả hàng và khoá sổ');

console.log(`\nKẾT QUẢ TRẢ HÀNG + KHOÁ SỔ: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
