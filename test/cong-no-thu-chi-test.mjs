// Kiểm thử đợt 3: số chứng từ, phiếu thu chi nhiều phiếu, ứng trước, hạn thanh toán, tuổi nợ, hạn mức. Cần D1 MỚI (bash test/dev.sh start).
// Phần cuối chạy ngẫu nhiên rồi so chéo mọi con số, có khoá sổ giữa chừng (HAT=..., BUOC=...).
import { createHash, randomUUID } from 'node:crypto';
const API = process.env.API || 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 700) : ''); } };
const gan = (a, b, e = 0.5) => Math.abs(Number(a) - Number(b)) <= e;
const goi = async (body, path = '/') => (await fetch(API + path, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } })).json();
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
async function apiLoi(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); return r.success ? '' : r.error; }
const lui = n => new Date(Date.now() + 7 * 3600e3 - n * 86400e3).toISOString().slice(0, 10), HOMNAY = lui(0);
const b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
await mig('migrate.initSchema');
await mig('migrate.insert', { table: 'Config', rows: [{ Key: 'SePayWebhookSecret', Value: 'bi-mat' }, { Key: 'SoDuTienMatDauKy', Value: 1000000 }] });
await mig('migrate.insert', { table: 'NguoiDung', rows: [{ MaNV: 'NV1', HoTen: 'Admin', TenDangNhap: 'admin', MatKhauHash: b64('phuonglinh2026'), VaiTro: 'Admin', TrangThai: 'Active' }, { MaNV: 'NV2', HoTen: 'KT', TenDangNhap: 'ketoan', MatKhauHash: b64('matkhau1'), VaiTro: 'KeToan', TrangThai: 'Active' }] });
await mig('migrate.insert', { table: 'HangHoa', rows: [{ MaHH: 'A', TenHH: 'Hàng A', Loai: 'HangHoa', DVT: 'Cái' }, { MaHH: 'DV', TenHH: 'Công', Loai: 'DichVu', DVT: 'lần' }] });
await mig('migrate.insert', { table: 'KhachHang', rows: [{ MaKH: 'K1', TenKH: 'Khách Một' }, { MaKH: 'K2', TenKH: 'Khách Hai' }, { MaKH: 'K3', TenKH: 'Khách Ba' }] });
await mig('migrate.insert', { table: 'NhaCungCap', rows: [{ MaNCC: 'N1', TenNCC: 'NCC Một' }] });
TOKEN = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const TEN = { K1: 'Khách Một', K2: 'Khách Hai', K3: 'Khách Ba' }, dv = (gia, thue = '0') => [{ MaHH: 'DV', SoLuong: 1, DonGia: gia, ThueSuat: thue }];
const ban = (Ngay, kh, gia, them = {}) => api('saveXuatBan', { data: { Ngay, MaKH: kh, TenKH: TEN[kh] || '', items: dv(gia), ...them } });
const xb = async id => (await api('getXuatBanList')).find(p => p.IDPhieu === id);
const no = (khoa, loaiDT = 'KH') => api('getThongTinNo', { loaiDT, khoa });
const thu = (khoa, SoTien, phanBo, them = {}) => ({ data: { loaiDT: 'KH', khoa, SoTien, PhuongThuc: 'ChuyenKhoan', phanBo, khoaGui: randomUUID(), ...them } });
const pb = (id, soTien, bang = 'XuatBan') => ({ bang, idPhieu: id, soTien });

console.log('1. Số chứng từ');
const a1 = await ban('2026-10-01', 'K1', 1000), a2 = await ban('2026-10-05', 'K1', 2000), a25 = await ban('2025-05-01', 'K2', 700);
ok(a1.phieu.SoCT === 'XB26-0001' && a2.phieu.SoCT === 'XB26-0002' && a25.phieu.SoCT === 'XB25-0001', 'số chạy riêng từng năm', [a1.phieu.SoCT, a2.phieu.SoCT, a25.phieu.SoCT]);
const cung = await Promise.all(Array.from({ length: 6 }, () => ban('2026-10-06', 'K3', 10)));
const soCung = cung.map(x => x.phieu.SoCT).sort();
ok(new Set(soCung).size === 6 && soCung[0] === 'XB26-0003' && soCung[5] === 'XB26-0008', '6 phiếu lưu cùng lúc: không trùng, không nhảy số', soCung);
await api('xoaPhieuXuat', { idPhieu: cung.find(x => x.phieu.SoCT === 'XB26-0008').idPhieu });
const lai = await ban('2026-10-07', 'K3', 10);
ok(lai.phieu.SoCT === 'XB26-0008', 'hoàn tác phiếu mới nhất thì số được dùng lại');
await api('suaPhieuXuat', { idPhieu: lai.idPhieu, data: { Ngay: '2025-12-31', MaKH: 'K3', TenKH: 'Khách Ba', items: dv(10) } });
ok((await xb(lai.idPhieu)).SoCT === 'XB25-0002', 'sửa phiếu sang năm khác thì cấp số theo năm đó', (await xb(lai.idPhieu)).SoCT);
const imp = await api('importChiTietBKMVBR', { invoices: [1, 2, 3].map(i => ({ loai: 'nhap', soHD: 'H' + i, ngay: i === 3 ? '2025-01-0' + i : '2026-01-0' + i, mst: '031' + i, tenDoiTac: 'NCC BK' + i, daThanhToanDu: true, items: [{ tenHang: 'Hàng A', dvt: 'Cái', soLuong: 100, donGia: 10, thueSuat: '0', loaiHangHoa: 'HangHoa' }] })) });
const nkBK = (await api('getNhapKhoList')).map(x => x.SoCT).sort(), quyBK = (await api('getSoQuyList')).map(q => q.SoCT).sort();
ok(imp.thanhCong === 3 && nkBK.join() === 'NK25-0001,NK26-0001,NK26-0002' && quyBK.join() === 'PC25-0001,PC26-0001,PC26-0002', 'nhập bảng kê: phiếu nhập và phiếu chi đều có số, tiền ghi theo ngày hoá đơn', [nkBK, quyBK]);
const kk = await api('saveKiemKe', { data: { Loai: 'KiemKe', Ngay: '2026-10-08', items: [{ MaHH: 'A', SoLuong: 300 }] } });
const sc = await api('saveSuaChua', { data: { Ngay: '2026-10-09', MaKH: 'K1', TenKH: 'Khách Một', TienCong: 500, items: [] } });
const gc = await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: '2026-10-10', MaDoiTac: 'K1', TenDoiTac: 'Khách Một', ChiPhiGiaCong: 300, items: [] } });
ok(kk.phieu.SoCT === 'KK26-0001' && sc.phieu.SoCT === 'SC26-0001' && gc.phieu.SoCT === 'GC26-0001', 'kiểm kê, sửa chữa, gia công có số');

console.log('2. Một lần thu cho nhiều phiếu, chọn ngày');
let t = await no('K1');
ok(t.dangNo === 3800 && t.phieu.length === 4 && t.phieu[0].idPhieu === a1.idPhieu, 'liệt kê đủ 4 phiếu còn nợ của khách, hạn sớm trước', t);
ok(/^NGAY_KHONG_HOP_LE/.test(await apiLoi('saveThanhToan', thu('K1', 100, [pb(a1.idPhieu, 100)], { Ngay: lui(-1) }))), 'không ghi ngày thu sau hôm nay');
ok(/^SO_TIEN/.test(await apiLoi('saveThanhToan', thu('K1', 1500, [pb(a1.idPhieu, 1500)]))), 'chia quá số nợ của phiếu bị chặn');
ok(/^SO_TIEN/.test(await apiLoi('saveThanhToan', thu('K1', 500, [pb(a1.idPhieu, 600)]))), 'chia nhiều hơn số tiền bị chặn');
ok(/^PHIEU_VUA/.test(await apiLoi('saveThanhToan', thu('K2', 100, [pb(a1.idPhieu, 100)]))), 'phiếu của khách khác bị chặn');
ok(/^CON_DU_TIEN/.test(await apiLoi('saveThanhToan', thu('K1', 1100, [pb(a1.idPhieu, 1000)]))), 'còn tiền chưa chia mà chưa đồng ý ghi ứng trước thì hỏi lại');
const yc = thu('K1', 2100, [pb(a1.idPhieu, 1000), pb(a2.idPhieu, 600), pb(sc.idPhieu, 500, 'SuaChua')], { Ngay: '2026-10-20', MoTa: 'CK 20/10' });
const ba = await Promise.all([1, 2, 3].map(() => goi({ action: 'saveThanhToan', token: TOKEN, ...yc })));
ok(ba.filter(r => r.success).length === 1 && ba.filter(r => /^(DA_GHI_ROI|PHIEU_VUA_THAY_DOI)/.test(r.error || '')).length === 2 && /^DA_GHI_ROI/.test(await apiLoi('saveThanhToan', yc)), 'bấm Lưu 3 lần cùng lúc chỉ ghi 1 lần', ba);
const pt = ba.find(r => r.success).data;
const quy = (await api('getSoQuyList')).filter(q => q.SoCT === pt.soCT);
ok(pt.soCT === 'PT26-0001' && quy.length === 3 && quy.every(q => q.Ngay === '2026-10-20' && q.MaNhom === quy[0].MaNhom), 'phiếu thu PT26-0001 gồm 3 phần, đúng ngày 20/10', quy);
t = await no('K1'); ok(t.dangNo === 1700 && t.phieu.length === 2, 'nợ còn 1.700', t.dangNo);
const khacKhoa = await Promise.all([1, 2].map(() => goi({ action: 'saveThanhToan', token: TOKEN, ...thu('K1', 1400, [pb(a2.idPhieu, 1400)]) })));
ok(khacKhoa.filter(r => r.success).length === 1 && (await xb(a2.idPhieu)).DaThu === 2000, 'hai người cùng thu một phiếu: chỉ 1 người ghi được', khacKhoa.map(r => r.error));
const sqk = await api('getSoQuyKy', { tuNgay: '2026-10-20', denNgay: '2026-10-20' });
ok(sqk.dong.length === 1 && sqk.dong[0].SoTien === 2100 && sqk.dong[0].CacPhieu.length === 3, 'sổ quỹ in ra 1 dòng 2.100 cho phiếu thu đó', sqk.dong);
let dc = await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: 'K1' });
ok(dc.soDuCuoiKy === 300 && dc.dong.some(d => d.soCT === 'PT26-0001' && d.thanhToan === 2100 && /XB26-0001, XB26-0002, SC26-0001/.test(d.dienGiai)), 'đối chiếu: 1 dòng thanh toán ghi rõ các phiếu', dc.dong);
await api('huyThanhToan', { idPhieu: quy[1].IDPhieu });
t = await no('K1'); ok(t.dangNo === 300 + 2100 && !(await api('getSoQuyList')).some(q => q.MaNhom === quy[0].MaNhom), 'huỷ là huỷ cả phiếu thu, nợ 3 phiếu tăng lại đủ', t.dangNo);
ok(await apiLoi('huyThanhToan', { idPhieu: quy[0].IDPhieu }) === 'KHONG_TIM_THAY', 'huỷ lần hai không trừ tiếp');
ok(/^LOAI_TIEN/.test(await apiLoi('capNhatThanhToanGiaCong', { idPhieu: gc.idPhieu, loaiTien: 'DaTra', soTien: 5, phuongThuc: 'TienMat' })) && await apiLoi('capNhatDaThuKH', { idPhieu: a1.idPhieu, soTien: -5, phuongThuc: 'TienMat' }) === 'SO_TIEN_KHONG_HOP_LE', 'chặn ghi nhầm chiều tiền, chặn số âm');

console.log('3. Ứng trước');
await api('saveThanhToan', thu('K2', 1000, [pb(a25.idPhieu, 700)], { choUngTruoc: true, Ngay: '2026-11-01' }));
t = await no('K2'); ok(t.ungTruoc === 300 && t.dangNo === -300 && t.phieu.length === 0, 'trả 1.000 cho nợ 700: dư 300 thành ứng trước', t);
await api('saveThanhToan', thu('K2', 500, [], { choUngTruoc: true, PhuongThuc: 'TienMat', Ngay: '2026-11-02' }));
let cn = await api('getCongNo');
ok(cn.ungTruocKH.length === 1 && cn.ungTruocKH[0].conLai === 800, 'khách đưa cọc 500: tab Công nợ hiện ứng trước 800', cn.ungTruocKH);
ok((await api('getSoQuyList')).filter(q => q.NguonGoc === 'UngTruoc:KH:K2').every(q => q.DoiTacGoc === 'Khách Hai' && !q.MoCoi), 'sổ quỹ hiện tên khách của khoản ứng trước');
const b1 = await ban('2026-11-10', 'K2', 600), b2 = await ban('2026-11-11', 'K2', 900);
ok(/^HET_UNG/.test(await apiLoi('saveThanhToan', thu('K2', 900, [pb(b2.idPhieu, 900)], { PhuongThuc: 'UngTruoc' }))), 'trừ quá tiền ứng trước bị chặn');
const quyTruoc = await api('getSoDuQuy');
// Lặp nhiều vòng vì 2 lượt gọi phải chen đúng vào nhau mới lộ lỗi.
let trungLuc = 0, ungAm = 0;
for (let v = 0; v < 12; v++) {
  const kq = await Promise.all([b1, b2, b1, b2].map(b => goi({ action: 'saveThanhToan', token: TOKEN, ...thu('K2', 450, [pb(b.idPhieu, 450)], { PhuongThuc: 'UngTruoc' }) })));
  if (kq.filter(r => r.success).length !== 1) trungLuc++; if ((await no('K2')).ungTruoc < 0) ungAm++;
  for (const b of [b1, b2]) for (const x of await api('getLichSuThanhToan', { bang: 'XuatBan', idPhieu: b.idPhieu })) await api('huyCanTru', { id: x.id });
}
ok(!trungLuc && !ungAm, 'ứng trước 800, nhiều người cùng trừ 450 vào 2 phiếu khác nhau: mỗi vòng chỉ 1 lần được ghi', [trungLuc, ungAm]);
const tru = await Promise.all([1, 2].map(() => goi({ action: 'saveThanhToan', token: TOKEN, ...thu('K2', 600, [pb(b1.idPhieu, 600)], { PhuongThuc: 'UngTruoc' }) })));
ok(tru.filter(r => r.success).length === 1, 'hai người cùng trừ ứng trước: chỉ 1 lần được ghi', tru.map(r => r.error));
await api('saveThanhToan', thu('K2', 200, [pb(b2.idPhieu, 200)], { PhuongThuc: 'UngTruoc' }));
t = await no('K2'); ok(t.ungTruoc === 0 && t.dangNo === 700 && JSON.stringify(await api('getSoDuQuy')) === JSON.stringify(quyTruoc), 'trừ ứng trước: hết ứng, nợ còn 700, quỹ không đổi', t);
dc = await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: 'K2' });
ok(dc.soDuCuoiKy === 700 && dc.dong.length === 5 && !dc.dong.some(d => /không có phiếu thu/.test(d.dienGiai)), 'đối chiếu: ứng trước nằm ở ngày nhận tiền, trừ vào phiếu không sinh dòng thừa', dc.dong);
const ungCoc = (await api('getSoQuyList')).find(q => q.NguonGoc === 'UngTruoc:KH:K2' && q.SoTien === 500);
ok(/^UNG_TRUOC_DA_DUNG/.test(await apiLoi('huyThanhToan', { idPhieu: ungCoc.IDPhieu })), 'không huỷ được khoản ứng trước đã dùng');
ok(/^PHIEU_DA_THU_CHI/.test(await apiLoi('xoaPhieuXuat', { idPhieu: b1.idPhieu })) && /^PHIEU_DA_THU_CHI/.test(await apiLoi('suaPhieuXuat', { idPhieu: b1.idPhieu, data: { MaKH: 'K1', items: dv(600) } })), 'phiếu đang dùng ứng trước: không xoá, không đổi sang khách khác');
const ls = await api('getLichSuThanhToan', { bang: 'XuatBan', idPhieu: b1.idPhieu });
ok(ls.length === 1 && ls[0].kieu === 'canTru', 'lịch sử thanh toán của phiếu có dòng trừ ứng trước', ls);
await api('huyCanTru', { id: ls[0].id });
t = await no('K2'); ok(t.ungTruoc === 600 && t.dangNo === 700, 'huỷ dòng trừ: ứng trước 600 trở lại, tổng nợ không đổi', t);
ok(/^HET_UNG/.test(await apiLoi('hoanUngTruoc', { data: { loaiDT: 'KH', khoa: 'K2', SoTien: 601, PhuongThuc: 'TienMat' } })), 'trả lại quá tiền ứng bị chặn');
await api('hoanUngTruoc', { data: { loaiDT: 'KH', khoa: 'K2', SoTien: 100, PhuongThuc: 'TienMat', khoaGui: 'x1' } });
ok(/^DA_GHI_ROI/.test(await apiLoi('hoanUngTruoc', { data: { loaiDT: 'KH', khoa: 'K2', SoTien: 100, PhuongThuc: 'TienMat', khoaGui: 'x1' } })) && (await no('K2')).ungTruoc === 500, 'trả lại 100, bấm lại không ghi thêm');
ok((await apiLoi('deleteKhachHang', { maKH: 'K2' })).startsWith('DANG_DUOC_SU_DUNG'), 'không xoá được khách còn ứng trước');
// Hàng trả: giữ tiền dư làm ứng trước
await api('saveThanhToan', thu('K2', 900 - 200, [pb(b2.idPhieu, 700)]));
const g = await api('getPhieuDeTra', { loai: 'TraBan', idPhieu: b2.idPhieu });
const th = await api('saveTraHang', { data: { Loai: 'TraBan', IDPhieuGoc: b2.idPhieu, items: [{ IDCT: g.items[0].ID, SoLuong: 1 }] } });
ok(th.phieu.SoCT === 'TH26-0001', 'phiếu trả hàng có số');
await api('chuyenDuVaoUngTruoc', { loai: 'TraBan', idPhieu: b2.idPhieu });
t = await no('K2'); ok(t.ungTruoc === 1400 && (await xb(b2.idPhieu)).DaThu === 0, 'tiền dư 900 của hàng trả chuyển thành ứng trước', t);
ok(/^PHIEU_DA_HOAN_TIEN/.test(await apiLoi('xoaTraHang', { idPhieu: th.idPhieu })), 'chưa xoá được phiếu trả khi tiền dư đã chuyển');
const am = (await api('getLichSuThanhToan', { bang: 'XuatBan', idPhieu: b2.idPhieu })).find(x => x.soTien < 0);
await api('huyCanTru', { id: am.id }); await api('xoaTraHang', { idPhieu: th.idPhieu });
ok((await no('K2')).dangNo === 600 - 500, 'huỷ ngược lại từng bước: số về đúng', await no('K2'));
await api('saveNhapKho', { data: { Ngay: '2026-11-15', MaNCC: 'N1', TenNCC: 'NCC Một', items: [{ MaHH: 'A', SoLuong: 1, DonGia: 400, ThueSuat: '0' }] } });
const nN = await no('N1', 'NCC');
await api('saveThanhToan', { data: { loaiDT: 'NCC', khoa: 'N1', SoTien: 1000, PhuongThuc: 'ChuyenKhoan', choUngTruoc: true, phanBo: [pb(nN.phieu[0].idPhieu, 400, 'NhapKho')] } });
ok((await no('N1', 'NCC')).ungTruoc === 600 && (await api('getCongNo')).ungTruocNCC[0].conLai === 600, 'trả nhà cung cấp dư: ghi ứng trước cho nhà cung cấp');

console.log('4. Hạn thanh toán, tuổi nợ, hạn mức');
const han = async id => (await api('getCongNo')).phaiThu.find(x => x.idPhieu === id);
const c1 = await ban(lui(20), 'K3', 5000), c2 = await ban(lui(50), 'K3', 6000), c3 = await ban(lui(80), 'K3', 7000), c4 = await ban(lui(200), 'K3', 8000);
ok((await han(c1.idPhieu)).soNgayQua === 0 && (await han(c2.idPhieu)).soNgayQua === 20 && (await han(c2.idPhieu)).han === lui(20), 'mặc định 30 ngày');
let tn = (await api('getTuoiNo', { loaiDT: 'KH' })).ds.find(x => x.khoa === 'K3');
ok(tn.chuaHan >= 5000 && tn.q30 === 6000 && tn.q60 >= 7000 && tn.q61 >= 8000 && tn.tong === tn.chuaHan + tn.q30 + tn.q60 + tn.q61, 'chia đúng nhóm tuổi nợ', tn);
await api('saveKhachHang', { data: { MaKH: 'K3', TenKH: 'Khách Ba', SoNgayNo: 60, HanMucNo: 30000 } });
ok((await han(c2.idPhieu)).soNgayQua === 0 && (await han(c3.idPhieu)).soNgayQua === 20, 'khách được nợ 60 ngày: hạn mọi phiếu tính lại');
await api('saveKhachHang', { data: { MaKH: 'K3', TenKH: 'Khách Ba', SoNgayNo: 0, HanMucNo: '' } });
ok((await han(c1.idPhieu)).soNgayQua === 20 && (await no('K3')).hanMuc === null, 'số ngày nợ 0 = trả ngay; bỏ trống hạn mức = không giới hạn');
await api('capNhatHanThanhToan', { bang: 'XuatBan', idPhieu: c1.idPhieu, han: lui(-10) });
ok((await han(c1.idPhieu)).soNgayQua === 0, 'hạn riêng của phiếu được ưu tiên');
ok(/^NGAY/.test(await apiLoi('capNhatHanThanhToan', { bang: 'XuatBan', idPhieu: c1.idPhieu, han: lui(30) })) && /^SO_KHONG_HOP_LE/.test(await apiLoi('saveKhachHang', { data: { MaKH: 'K3', TenKH: 'Khách Ba', SoNgayNo: -1 } })), 'hạn trước ngày phiếu, số ngày âm bị chặn');
await api('saveKhachHang', { data: { MaKH: 'K3', TenKH: 'Khách Ba', SDT: '09' } });
ok((await api('getKhachHangList')).find(k => k.MaKH === 'K3').SoNgayNo === 0, 'sửa thông tin khác không làm mất số ngày nợ');
await api('capNhatCauHinhCongNo', { data: { SoNgayNoKH: 15 } });
ok((await api('getCauHinhCongNo')).SoNgayNoKH === 15 && (await api('getCauHinhCongNo')).SoNgayNoNCC === 30, 'đổi mức chung');
const db0 = await api('getDashboard'), qh0 = (await api('getCongNo')).phaiThu.filter(x => x.soNgayQua > 0);
ok(db0.noQuaHan.so === qh0.length && gan(db0.noQuaHan.tong, qh0.reduce((s, x) => s + x.conNo, 0)), 'Tổng quan và Công nợ cùng một cách tính quá hạn', db0.noQuaHan);
const tokA = TOKEN; TOKEN = (await goi({ action: 'login', tenDangNhap: 'ketoan', password: 'matkhau1' })).token;
ok(await apiLoi('huyCanTru', { id: 'x' }) === 'KHONG_CO_QUYEN' && await apiLoi('capNhatCauHinhCongNo', { data: {} }) === 'KHONG_CO_QUYEN' && !(await apiLoi('getTuoiNo', { loaiDT: 'NCC' })), 'phân quyền'); TOKEN = tokA;

console.log('5. Chạy ngẫu nhiên, có khoá sổ giữa chừng');
let hat = Number(process.env.HAT) || 311; const rnd = () => { hat = (hat * 1103515245 + 12345) & 0x7fffffff; return hat / 0x7fffffff; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), chon = x => x[ri(0, x.length - 1)], dem = {}, loiLa = [];
const lam = async (act, x) => { const r = await goi({ action: act, token: TOKEN, ...x }); const k = r.success ? 'được' : r.error.split(':')[0]; dem[k] = (dem[k] || 0) + 1; if (!r.success && !/^[A-Z_]+(:|$)/.test(r.error)) loiLa.push([act, r.error]); return r; };
async function buoc() {
  const v = rnd(), ngay = lui(ri(0, 70)), kh = chon(['K1', 'K2', 'K3']);
  if (v < 0.14) return lam('saveXuatBan', { data: { Ngay: ngay, MaKH: kh, TenKH: TEN[kh], items: chon([dv(ri(100, 9999), '8'), [{ MaHH: 'A', SoLuong: ri(1, 4), DonGia: ri(50, 999), ThueSuat: '10' }]]) } });
  if (v < 0.20) return lam('saveNhapKho', { data: { Ngay: ngay, MaNCC: 'N1', TenNCC: 'NCC Một', items: [{ MaHH: 'A', SoLuong: ri(1, 9), DonGia: ri(20, 300), ThueSuat: '8' }] } });
  if (v < 0.24) return lam('saveSuaChua', { data: { Ngay: ngay, MaKH: kh, TenKH: TEN[kh], TienCong: ri(100, 999), items: [] } });
  if (v < 0.28) return lam('saveGiaCong', { data: { Ngay: ngay, Loai: chon(['NhanGiaCongChoKhach', 'ThueNgoaiGiaCong']), MaDoiTac: 'N1', TenDoiTac: 'NCC Một', ...(rnd() < 0.6 ? { Loai: 'NhanGiaCongChoKhach', MaDoiTac: kh, TenDoiTac: TEN[kh] } : { Loai: 'ThueNgoaiGiaCong' }), ChiPhiGiaCong: ri(100, 999), items: [] } });
  if (v < 0.58) {
    const loaiDT = rnd() < 0.75 ? 'KH' : 'NCC', khoa = loaiDT === 'KH' ? kh : 'N1', tt = await no(khoa, loaiDT), PhuongThuc = chon(['TienMat', 'ChuyenKhoan', 'UngTruoc']);
    let con = PhuongThuc === 'UngTruoc' ? tt.ungTruoc : ri(100, 15000); const phanBo = [], tong0 = con;
    for (const p of tt.phieu.slice(0, ri(0, 6))) { const x = Math.min(con, chon([p.conNo, Math.ceil(p.conNo / 2)])); if (x > 0) { phanBo.push(pb(p.idPhieu, x, p.bang)); con -= x; } }
    return lam('saveThanhToan', { data: { loaiDT, khoa, PhuongThuc, SoTien: PhuongThuc === 'UngTruoc' ? tong0 - con : tong0, Ngay: ngay, phanBo, choUngTruoc: rnd() < 0.8, khoaGui: randomUUID() } });
  }
  const dsXB = await api('getXuatBanList'), dsNK = await api('getNhapKhoList');
  if (v < 0.63) { const p = chon(dsXB); return lam('capNhatDaThuKH', { idPhieu: p.IDPhieu, soTien: chon([p.TongTien, 77]), phuongThuc: 'TienMat', ngay }); }
  if (v < 0.71) { const loai = chon(['TraBan', 'TraBan', 'TraMua']), p = chon(loai === 'TraBan' ? dsXB : dsNK), ct = await api('getPhieuDeTra', { loai, idPhieu: p.IDPhieu }); return lam('saveTraHang', { data: { Loai: loai, IDPhieuGoc: p.IDPhieu, Ngay: chon([ngay, HOMNAY]), items: ct.items.map(i => ({ IDCT: i.ID, SoLuong: i.ConTraDuoc })) } }); }
  if (v < 0.80) { const c0 = await api('getCongNo'), ds = [...c0.hoanKhach.map(x => ['TraBan', x]), ...c0.nccHoan.map(x => ['TraMua', x])]; if (!ds.length) return; const [loai, x] = chon(ds); return rnd() < 0.5 ? lam('chuyenDuVaoUngTruoc', { loai, idPhieu: x.idPhieu }) : lam('hoanTienTraHang', { loai, idPhieu: x.idPhieu, soTien: Math.max(1, Math.round(x.canHoan)), phuongThuc: 'TienMat', ngay }); }
  if (v < 0.83) return lam('hoanUngTruoc', { data: { loaiDT: 'KH', khoa: kh, SoTien: ri(1, 500), PhuongThuc: 'TienMat', Ngay: ngay } });
  if (v < 0.90) return lam('huyThanhToan', { idPhieu: chon(await api('getSoQuyList')).IDPhieu });
  if (v < 0.94) { const l = (await api('getLichSuThanhToan', { bang: 'XuatBan', idPhieu: chon(dsXB).IDPhieu })).find(x => x.kieu === 'canTru'); return l && lam('huyCanTru', { id: l.id }); }
  if (v < 0.97) return lam('xoaPhieuXuat', { idPhieu: chon(dsXB).IDPhieu });
  if (v < 0.985) return lam('suaPhieuXuat', { idPhieu: chon(dsXB).IDPhieu, data: { Ngay: ngay, MaKH: kh, TenKH: TEN[kh], items: dv(ri(100, 9999)) } });
  const dsTH = await api('getTraHangList'); return dsTH.length && lam('xoaTraHang', { idPhieu: chon(dsTH).IDPhieu });
}
async function soCheo() {
  const loi = [], cn = await api('getCongNo'), quy = await api('getSoQuyList'), exCT = (await api('exportTable', { table: 'CanTru' })).rows;
  for (const [ds, bang, cot, chieu] of [[await api('getXuatBanList'), 'XuatBan', 'DaThu', 'Thu'], [await api('getNhapKhoList'), 'NhapKho', 'DaTra', 'Chi'], [await api('getSuaChuaList'), 'SuaChua', 'DaThu', 'Thu']]) {
    for (const x of ds) { const q = quy.filter(y => y.NguonGoc === `${bang}:${x.IDPhieu}`).reduce((s, y) => s + (y.Loai === chieu ? 1 : -1) * y.SoTien, 0) + exCT.filter(y => y.IDPhieu === x.IDPhieu).reduce((s, y) => s + y.SoTien, 0); if (!gan(q, x[cot] || 0, 0.01)) loi.push(['đã thu', x.SoCT, q, x[cot]]); }
    const so = ds.map(x => x.SoCT); if (new Set(so).size !== so.length || so.some(z => !/^[A-Z]{2}\d\d-\d{4}$/.test(z))) loi.push(['số chứng từ', bang]);
  }
  if (quy.some(q => !q.SoCT)) loi.push('phiếu thu chi thiếu số');
  let tongDu = {};
  for (const [loaiDT, thu0, hoan, ung] of [['KH', cn.phaiThu, cn.hoanKhach, cn.ungTruocKH], ['NCC', cn.phaiTra, cn.nccHoan, cn.ungTruocNCC]]) {
    if (ung.some(u => u.conLai < 0)) loi.push(['ứng trước âm', ung]);
    const dt = await api('getDoiTuongCongNo', { loaiDT }); let tongDC = 0;
    for (const x of dt) { const k = await api('getDoiChieuCongNo', { loaiDT, khoa: x.khoa }); tongDC += k.soDuCuoiKy; if (!gan(k.soDuCuoiKy, x.conNo, 4)) loi.push(['đối chiếu', x.ten, k.soDuCuoiKy, x.conNo]); const n = await no(x.khoa, loaiDT); if (!gan(n.dangNo, x.conNo, 3)) loi.push(['thông tin nợ', x.ten, n.dangNo, x.conNo]); }
    const cong = thu0.reduce((s, x) => s + x.conNo, 0) + hoan.reduce((s, x) => s + x.conNo, 0) - ung.reduce((s, x) => s + x.conLai, 0);
    if (!gan(tongDC, cong, 12)) loi.push(['công nợ', loaiDT, tongDC, cong]); tongDu[loaiDT] = cong;
    const tuoi = (await api('getTuoiNo', { loaiDT })).ds; if (!gan(tuoi.reduce((s, x) => s + x.tong, 0), thu0.reduce((s, x) => s + x.conNo, 0), 10)) loi.push(['tuổi nợ', loaiDT]);
  }
  for (const [pt, k] of [['TienMat', 'tienMat'], ['ChuyenKhoan', 'chuyenKhoan']]) { const a = await api('getSoQuyKy', { phuongThuc: pt }), b = (await api('getSoDuQuy'))[k]; if (!gan(a.soDuCuoiKy, b.soDu)) loi.push(['sổ quỹ', pt, a.soDuCuoiKy, b.soDu]); }
  return loi;
}
const N = Number(process.env.BUOC) || 360, D = lui(25); let chup = null;
for (let i = 1; i <= N; i++) {
  await buoc();
  if (i === Math.floor(N / 2)) { const s0 = await soCheo(); ok(!s0.length, 'trước khi khoá: mọi số khớp', s0); await api('khoaSo', { ngay: D }); chup = await api('getDoiTuongCongNo', { loaiDT: 'KH' }).then(async ds => Object.fromEntries(await Promise.all(ds.map(async x => [x.khoa, (await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: x.khoa, denNgay: D })).soDuCuoiKy])))); }
  else if (i % 60 === 0) { const l = await soCheo(); ok(!l.length, `sau ${i} thao tác: đã thu, số chứng từ, đối chiếu, công nợ, ứng trước, tuổi nợ, sổ quỹ đều khớp`, l); }
}
console.log('   ', JSON.stringify(dem));
const kl = await api('kiemLaiKyKhoa'); ok(kl.khop, 'kỳ đã khoá không lệch dù có trừ ứng trước, chuyển dư, trả hàng sau đó', kl);
for (const [k, v] of Object.entries(chup)) { const n = (await api('getDoiChieuCongNo', { loaiDT: 'KH', khoa: k, denNgay: D })).soDuCuoiKy; if (!gan(n, v, 3)) ok(false, 'dư nợ tại ngày khoá của ' + k + ' bị đổi', [v, n]); }
ok(!loiLa.length, 'không có lỗi kỹ thuật nào', loiLa.slice(0, 3)); ok(dem['được'] > N / 3 && (dem.DA_KHOA_SO || 0) > 5, 'thử đủ cả việc được phép và việc bị chặn');
console.log(`\nKẾT QUẢ THU CHI + CÔNG NỢ: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
