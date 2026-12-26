// Kiểm thử máy chủ: lãi gồm linh kiện / vật tư, huỷ phiếu sửa, giữ giá vốn khi sửa, nhập lịch sử, xoá phiếu nhập,
// bán cùng lúc, ngày gõ nhầm, quyền theo vai, nhật ký xoá. Cần D1 MỚI (bash test/dev.sh start).
import { createHash } from 'node:crypto';
const API = process.env.API || 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 600) : ''); } };
const goi = async body => (await fetch(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } })).json();
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
const loi = async (action, extra = {}) => { const r = await goi({ action, token: TOKEN, ...extra }); return r.success ? '' : String(r.error); };
const b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
const ngayVN = lui => new Date(Date.now() + 7 * 36e5 - lui * 864e5).toISOString().slice(0, 10);
const HOM = ngayVN(0), NAM = HOM.slice(0, 4);
await mig('migrate.initSchema');
const VAI = [['NV1', 'admin', 'Admin', 'phuonglinh2026'], ['NV2', 'ketoan', 'KeToan', 'matkhau1'], ['NV3', 'banhang', 'BanHang', 'matkhau1'], ['NV4', 'kythuat', 'KyThuat', 'matkhau1']];
await mig('migrate.insert', { table: 'NguoiDung', rows: VAI.map(([MaNV, TenDangNhap, VaiTro, mk]) => ({ MaNV, HoTen: TenDangNhap, TenDangNhap, MatKhauHash: b64(mk), VaiTro, TrangThai: 'Active' })) });
await mig('migrate.insert', { table: 'HangHoa', rows: [{ MaHH: 'A', TenHH: 'Hàng A', Loai: 'HangHoa', DVT: 'Cái' }, { MaHH: 'B', TenHH: 'Hàng B', Loai: 'HangHoa', DVT: 'Cái' }, { MaHH: 'C', TenHH: 'Hàng C', Loai: 'HangHoa', DVT: 'Cái' }, { MaHH: 'DV', TenHH: 'Công', Loai: 'DichVu', DVT: 'lần' }] });
await mig('migrate.insert', { table: 'KhachHang', rows: [{ MaKH: 'K1', TenKH: 'Khách Một', MST: '0312345678', HanMucNo: 5000000, SoNgayNo: 15 }] });
await mig('migrate.insert', { table: 'NhaCungCap', rows: [{ MaNCC: 'N1', TenNCC: 'NCC Một' }] });
const tok = {};
for (const [, ten, , mk] of VAI) tok[ten] = (await goi({ action: 'login', tenDangNhap: ten, password: mk })).token;
const la = ten => { TOKEN = tok[ten]; };
la('admin');

const d = (MaHH, SoLuong, DonGia) => ({ MaHH, SoLuong, DonGia, ThueSuat: '0' });
const nhap = (items, them = {}) => api('saveNhapKho', { data: { Ngay: ngayVN(20), MaNCC: 'N1', TenNCC: 'NCC Một', items, ...them } });
const ban = (items, them = {}) => api('saveXuatBan', { data: { Ngay: ngayVN(5), MaKH: 'K1', TenKH: 'Khách Một', items, ...them } });
const bc = () => api('getBaoCaoDoanhThu', { tuNgay: '2015-01-01', denNgay: '2099-12-31' });
const hh = async ma => (await api('getHangHoaList')).find(h => h.MaHH === ma);
const sc = async id => (await api('getSuaChuaList')).find(p => p.IDPhieu === id);
const noKH = async () => (await api('getThongTinNo', { loaiDT: 'KH', khoa: 'K1' })).dangNo;

console.log('1. Lợi nhuận gộp trừ cả linh kiện sửa chữa, vật tư gia công');
await nhap([d('A', 10, 100), d('B', 10, 1000), d('C', 2, 50)]);
const s1 = await api('saveSuaChua', { data: { Ngay: ngayVN(5), MaKH: 'K1', TenKH: 'Khách Một', TienCong: 1000, items: [d('B', 2, 1500)] } });
let b = await bc();
ok(b.giaVonVatTu === 2000 && b.loiNhuanGop === 4000 - 2000, 'sửa chữa: doanh thu 4.000 trừ linh kiện 2.000', [b.doanhThu, b.giaVonVatTu, b.loiNhuanGop]);
const g1 = await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: ngayVN(5), MaDoiTac: 'K1', TenDoiTac: 'Khách Một', MoTaCongViec: 'In', ChiPhiGiaCong: 700, items: [d('A', 3, 0)] } });
b = await bc();
ok(b.giaVonVatTu === 2300 && b.loiNhuanGop === 4700 - 2300, 'gia công: trừ thêm vật tư 300', [b.giaVonVatTu, b.loiNhuanGop]);
const db = await api('getDashboard');
ok(db.chuoi12Thang.reduce((s, m) => s + m.loiNhuan, 0) === 2400, 'biểu đồ 12 tháng cùng số lãi', db.chuoi12Thang.map(m => m.loiNhuan));

console.log('2. Huỷ phiếu sửa chữa');
const noTruoc = await noKH();
await api('capNhatTrangThaiSuaChua', { idPhieu: s1.idPhieu, trangThai: 'Huy' });
b = await bc();
ok(b.doanhThuSuaChua === 0 && b.giaVonVatTu === 300, 'phiếu huỷ không còn doanh thu, không còn giá vốn linh kiện', [b.doanhThuSuaChua, b.giaVonVatTu]);
ok((await hh('B')).TonKho === 10, 'linh kiện được trả lại kho', (await hh('B')).TonKho);
ok(await noKH() === noTruoc - 4000, 'khách không còn nợ phiếu huỷ', [noTruoc, await noKH()]);
ok(/PHIEU_DA_HUY/.test(await loi('capNhatDaThuSuaChua', { idPhieu: s1.idPhieu, soTien: 100, phuongThuc: 'TienMat' })), 'không thu tiền phiếu đã huỷ');
await ban([d('B', 10, 2000)]);
ok(/KHONG_DU_TON_KHO/.test(await loi('capNhatTrangThaiSuaChua', { idPhieu: s1.idPhieu, trangThai: 'DangSua' })), 'bỏ huỷ khi linh kiện đã bán hết -> chặn');
const x0 = (await api('getXuatBanList'))[0];
await api('xoaPhieuXuat', { idPhieu: x0.IDPhieu });
await api('capNhatTrangThaiSuaChua', { idPhieu: s1.idPhieu, trangThai: 'DangSua' });
ok((await hh('B')).TonKho === 8 && (await bc()).doanhThuSuaChua === 4000, 'bỏ huỷ: trừ kho và tính doanh thu lại');
await api('capNhatDaThuSuaChua', { idPhieu: s1.idPhieu, soTien: 100, phuongThuc: 'TienMat' });
ok(/PHIEU_DA_THU_CHI/.test(await loi('capNhatTrangThaiSuaChua', { idPhieu: s1.idPhieu, trangThai: 'Huy' })), 'đã thu tiền thì không huỷ được');

console.log('3. Sửa phiếu cũ giữ giá vốn lúc bán');
const x1 = await ban([d('A', 2, 500)]);
await nhap([d('A', 100, 900)], { Ngay: ngayVN(1) });
ok((await hh('A')).GiaVonTB > 500, 'giá vốn hiện tại đã đổi', (await hh('A')).GiaVonTB);
await api('suaPhieuXuat', { idPhieu: x1.idPhieu, data: { Ngay: ngayVN(5), MaKH: 'K1', TenKH: 'Khách Một', items: [d('A', 2, 550)] } });
let ct = (await api('getXuatBanDetail', { idPhieu: x1.idPhieu })).items;
ok(ct[0].GiaVon === 100, 'sửa đơn giá: giá vốn dòng giữ 100', ct[0].GiaVon);
await api('suaPhieuXuat', { idPhieu: x1.idPhieu, data: { Ngay: ngayVN(5), MaKH: 'K1', TenKH: 'Khách Một', items: [d('A', 2, 550), d('C', 1, 80)] } });
ct = (await api('getXuatBanDetail', { idPhieu: x1.idPhieu })).items;
ok(ct.find(i => i.MaHH === 'C').GiaVon === 50 && ct.find(i => i.MaHH === 'A').GiaVon === 100, 'thêm mặt hàng mới: lấy giá vốn tại ngày phiếu', ct.map(i => i.GiaVon));

console.log('4. Nhập dữ liệu lịch sử');
const ls = (SoHDDT, TongTien, them = {}) => ({ loai: 'xuat', SoHDDT, KyHieuHD: '1C26TPL', Ngay: ngayVN(40), TenDoiTac: 'Khách Một', MST: '0312345678', TongTien, daThanhToanDu: true, ...them });
const nhapLS = (...items) => api('importLichSuTuBangKe', { items });
const dt0 = (await bc()).doanhThu;
let r = await nhapLS(ls('901', 1080000, { TienThue: 80000 }), ls('902', 1100000, { TruocThue: 1000000 }), ls('903', 1080000, { ThueSuat: '8' }));
ok(r.thanhCong === 3 && (await bc()).doanhThu === dt0 + 3000000, 'doanh thu tính trước thuế (tiền thuế / cột trước thuế / thuế suất)', [r, (await bc()).doanhThu - dt0]);
r = await nhapLS(ls('901', 1080000, { TienThue: 80000 }), ls('0000902', 1100000, { TruocThue: 1000000 }), ls('904', 500, { ThueSuat: '0' }), ls('904', 500, { ThueSuat: '0' }));
ok(r.thanhCong === 1 && r.daTonTai === 3, 'nhập lại / trùng trong cùng lô không tạo phiếu lần 2', r);
const quy = (await api('getSoQuyList')).filter(q => q.SoTien === 1080000);
ok(quy.length === 2 && quy.every(q => q.Ngay === ngayVN(40)), 'tiền đã thu ghi theo ngày hoá đơn, không dồn vào hôm nay', quy.map(q => q.Ngay));
r = await nhapLS(ls('905', 100, { Ngay: '2062-01-01' }), ls('906', 100, { loai: 'x' }), ls('907', 100, { MST: '' , TienThue: 500 }));
ok(r.thanhCong === 0 && r.loi.length === 3, 'ngày sai, loại sai, thuế lớn hơn tổng -> báo lỗi từng dòng', r.loi);

console.log('5. Xoá phiếu nhập đã bán hàng');
await mig('migrate.insert', { table: 'HangHoa', rows: [{ MaHH: 'D', TenHH: 'Hàng D', Loai: 'HangHoa', DVT: 'Cái' }] });
const nD = await nhap([d('D', 5, 10)]);
await ban([d('D', 3, 20)]);
ok(/^TON_KHO_SE_AM: .*Hàng D/.test(await loi('xoaPhieuNhap', { idPhieu: nD.idPhieu })) && (await hh('D')).TonKho === 2, 'chặn xoá làm âm kho');
await api('xoaPhieuNhap', { idPhieu: nD.idPhieu, choPhepTonKhoAm: true });
ok((await hh('D')).TonKho === -3, 'xác nhận thì xoá được');

console.log('6. Hai người bán món cuối cùng cùng lúc');
for (let lan = 1; lan <= 5; lan++) {
  const ma = 'E' + lan;
  await mig('migrate.insert', { table: 'HangHoa', rows: [{ MaHH: ma, TenHH: ma, Loai: 'HangHoa', DVT: 'Cái' }] });
  await nhap([d(ma, 1, 10)]);
  const kq = await Promise.all([1, 2, 3].map(() => goi({ action: 'saveXuatBan', token: TOKEN, data: { Ngay: HOM, TenKH: 'Khách lẻ', items: [d(ma, 1, 20)] } })));
  const t = (await hh(ma)).TonKho, n = kq.filter(x => x.success).length;
  if (n !== 1 || t !== 0) { ok(false, `lần ${lan}: chỉ 1 phiếu được lưu`, [n, t, kq.map(x => x.error)]); break; }
  if (lan === 5) ok(true, '5 lần bấm 3 phiếu cùng lúc: mỗi lần chỉ 1 phiếu được lưu, tồn = 0');
}

console.log('7. Ngày gõ nhầm');
for (const [ten, Ngay] of [['năm 2062', '2062-01-01'], ['ngày không có thật', NAM + '-02-30'], ['năm 1999', '1999-05-05'], ['trước 30 ngày tới', ngayVN(-30)]]) {
  ok(/NGAY_KHONG_HOP_LE/.test(await loi('saveXuatBan', { data: { Ngay, TenKH: 'Khách lẻ', items: [d('DV', 1, 5)] } })), `chặn phiếu bán ${ten}`);
}
ok(/NGAY_KHONG_HOP_LE/.test(await loi('saveThuChi', { data: { Ngay: ngayVN(-3), Loai: 'Thu', SoTien: 1000, PhuongThuc: 'TienMat' } })), 'chặn khoản thu ngày tương lai');
ok(await loi('saveXuatBan', { data: { Ngay: ngayVN(-3), TenKH: 'Khách lẻ', items: [d('DV', 1, 5)] } }) === '', 'phiếu ghi trước vài ngày vẫn lưu được');

console.log('8. Quyền theo vai');
const CHAN = { kythuat: ['getXuatBanList', 'saveXuatBan', 'saveHangHoa', 'getSoQuyList', 'getSoDuQuy', 'getCongNo', 'getThongTinNo', 'saveBaoGia', 'saveNhapKho', 'saveThanhToan', 'getBaoCaoDoanhThu', 'capNhatDaThuSuaChua', 'importLichSuTuBangKe', 'saveNhaCungCap', 'saveKiemKe', 'xoaPhieuXuat', 'getNhatKy', 'saveNguoiDung', 'exportTable'],
  banhang: ['getNhapKhoList', 'saveNhapKho', 'getSoQuyList', 'saveThuChi', 'getSoDuQuy', 'getBaoCaoDoanhThu', 'saveNhaCungCap', 'importChiTietBKMVBR', 'hoanTienTraHang', 'hoanUngTruoc', 'capNhatDaTraNCC', 'getNhapXuatTon', 'xoaPhieuSuaChua'],
  ketoan: ['saveNguoiDung', 'xoaPhieuXuat', 'getNhatKy', 'exportTable', 'khoaSo', 'saveKiemKe'] };
for (const [vai, ds] of Object.entries(CHAN)) {
  la(vai);
  const lot = [];
  for (const a of ds) if (await loi(a, { data: {}, idPhieu: 'x' }) !== 'KHONG_CO_QUYEN') lot.push(a);
  ok(!lot.length, `${vai}: ${ds.length} lệnh ngoài quyền đều bị chặn`, lot);
}
la('banhang');
ok(await loi('saveThanhToan', { data: { loaiDT: 'NCC', khoa: 'N1', SoTien: 1 } }) === 'KHONG_CO_QUYEN' && await loi('getThongTinNo', { loaiDT: 'NCC', khoa: 'N1' }) === 'KHONG_CO_QUYEN', 'bán hàng không đụng được tiền nhà cung cấp');
let cn = await api('getCongNo');
ok(cn.phaiThu.length > 0 && !cn.phaiTra.length, 'bán hàng thấy phải thu, không thấy phải trả', [cn.phaiThu.length, cn.phaiTra.length]);
await api('saveKhachHang', { data: { MaKH: 'K1', TenKH: 'Khách Một', MST: '0312345678', HanMucNo: '', SoNgayNo: '' } });
la('admin');
const k1 = (await api('getKhachHangList')).find(k => k.MaKH === 'K1');
ok(k1.HanMucNo === 5000000 && k1.SoNgayNo === 15, 'bán hàng sửa khách không xoá được hạn mức nợ', k1);
for (const vai of ['banhang', 'kythuat']) {
  la(vai);
  const dbv = await api('getDashboard'), init = await api('getInitData');
  ok(dbv.gioiHan && dbv.doanhThuThangNay === undefined && dbv.chuoi12Thang === undefined && dbv.congNoPhaiTra === undefined && !init.nhapKhoList.length && (vai === 'banhang') === (init.xuatBanList.length > 0),
    `${vai}: tổng quan và dữ liệu đầu trang không lộ doanh thu, phiếu nhập`, Object.keys(dbv));
}
la('kythuat');
ok((await api('getSuaChuaList')).length > 0 && await loi('saveSuaChua', { data: { Ngay: HOM, TenKH: 'Khách lẻ', TienCong: 1, items: [] } }) === '', 'kỹ thuật vẫn lập được phiếu sửa chữa');

console.log('9. Không tự mất quyền quản trị cuối cùng');
la('admin');
ok(/CAN_IT_NHAT_1_ADMIN/.test(await loi('saveNguoiDung', { data: { MaNV: 'NV1', HoTen: 'admin', TenDangNhap: 'admin', VaiTro: 'KeToan' } })), 'admin duy nhất không tự hạ vai');
ok(/CAN_IT_NHAT_1_ADMIN/.test(await loi('khoaMoNguoiDung', { maNV: 'NV1', trangThai: 'Locked' })), 'không khoá admin duy nhất');
ok(/VAI_TRO_KHONG_HOP_LE/.test(await loi('saveNguoiDung', { data: { MaNV: 'NV2', HoTen: 'kt', TenDangNhap: 'ketoan', VaiTro: 'SieuNhan' } })), 'vai lạ bị từ chối');

console.log('10. Nhật ký xoá ghi rõ đã xoá gì');
const x9 = await ban([d('DV', 2, 12345)], { Ngay: HOM });
await api('xoaPhieuXuat', { idPhieu: x9.idPhieu });
const nk = (await api('getNhatKy')).find(l => l.ChiTiet.includes('12'));
ok(!!nk && /Khách Một/.test(nk.ChiTiet) && /Công/.test(nk.ChiTiet) && /24\.?690/.test(nk.ChiTiet), 'có tên khách, mặt hàng, số tiền', (await api('getNhatKy'))[0]);
console.log(`\nKẾT QUẢ AN TOÀN SỐ LIỆU + QUYỀN: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
