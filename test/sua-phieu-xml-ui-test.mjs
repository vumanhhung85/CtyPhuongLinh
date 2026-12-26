// Đi qua các chỗ vừa sửa bằng Chromium thật: số lượng khi sửa phiếu, tên có dấu nháy, MST tự điền, thuế theo ngày, XML có chiết khấu.
// Chạy SAU api-test trên cùng D1: node test/api-test.mjs && node test/sua-phieu-xml-ui-test.mjs (cần PL_TOOLS, PL_CHROME, PL_SHOTS)
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const require = createRequire(process.env.PL_TOOLS + '/package.json'); const { chromium } = require('playwright-core');
const S = (process.env.PL_SHOTS || '/tmp') + '/sua-phieu/'; mkdirSync(S, { recursive: true });
const API = 'http://localhost:8787', WEB = 'http://localhost:8000', loi = []; let pass = 0, fail = 0;
const ok = (d, t, c) => { if (d) { pass++; console.log('  ✓', t); } else { fail++; console.log('  ✗', t, c !== undefined ? JSON.stringify(c).slice(0, 500) : ''); } };
const br = await chromium.launch({ executablePath: process.env.PL_CHROME }), cho = ms => new Promise(r => setTimeout(r, ms));
async function mo(vp) {
  const ctx = await br.newContext({ viewport: vp, acceptDownloads: true });
  await ctx.route('**/js/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: `window.PL_CONFIG={API_URL:'${API}'};` }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|img\.vietqr\.io/, r => r.abort());
  await ctx.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx/, r => r.fulfill({ contentType: 'application/javascript', path: process.env.PL_TOOLS + '/node_modules/xlsx/dist/xlsx.full.min.js' }));
  const p = await ctx.newPage(); p.on('pageerror', e => loi.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) loi.push(m.text()); });
  await p.goto(WEB + '/index.html'); await p.fill('#userInput', 'admin'); await p.fill('#pwInput', 'phuonglinh2026'); await p.click('#btnLogin'); await p.waitForSelector('#dashCards .kpi .val'); return p;
}
const p = await mo({ width: 1440, height: 900 });
const ap = (a, x) => p.evaluate(([a, x]) => apiCall(a, x), [a, x]), chu = s => p.innerText(s), chup = n => p.screenshot({ path: S + n + '.png' });
const tab = async (pg, t) => { await pg.evaluate(t => switchTab(t), t); await cho(500); };
const luu = async (pg = p) => { await pg.click('#modalCard .modalActions .btn:not(.secondary)'); await cho(800); }, dangMo = () => p.locator('#modalBg.active').count(), dong = () => p.evaluate(() => closeModal());
const chonKhach = async ma => { await p.evaluate(ma => { const s = document.getElementById('fDoiTac'); s.value = ma; s.dispatchEvent(new Event('change', { bubbles: true })); }, ma); await cho(400); };
const chonHang = async (ten, i = 0) => { const o = p.locator('#modalCard .itemHHSearch').nth(i); await o.fill(ten); await cho(200); await o.locator('xpath=..').locator('.hhComboItem').first().dispatchEvent('mousedown'); await cho(250); };
const H = '2026-12-20', T27 = '2027-01-05', TEN = 'Màn hình Dell 24" <IPS> O\'Hara & Co', KHACH = 'Công ty TNHH "Sao Mai" Bình Dương';
const cap = (await ap('saveHangHoa', { data: { TenHH: 'Cáp thử số lượng', Loai: 'HangHoa', DVT: 'Mét', DVTNhap: 'Cuộn 12"', HeSoQuyDoi: 300, GiaBan: 5000 } })).maHH;
const mh = (await ap('saveHangHoa', { data: { TenHH: TEN, Loai: 'HangHoa', DVT: 'Cái 24"', GiaBan: 3000000, GhiChu: 'Loại 24" viền mỏng' } })).maHH;
const kh = (await ap('saveKhachHang', { data: { TenKH: KHACH, MST: '0300000001' } })).id, kh2 = (await ap('saveKhachHang', { data: { TenKH: 'Khách thứ hai', MST: '0300000002' } })).id, kh3 = (await ap('saveKhachHang', { data: { TenKH: 'Khách không MST' } })).id;
const ncc = (await ap('saveNhaCungCap', { data: { TenNCC: 'NCC "Tân Phú" 1', MST: '0300000005' } })).id;
await ap('saveNhapKho', { data: { Ngay: H, items: [{ MaHH: cap, SoLuong: 200000, DonGia: 3000, ThueSuat: '8' }, { MaHH: mh, SoLuong: 50, DonGia: 2000000, ThueSuat: '8' }] } });
await p.reload(); await p.waitForSelector('#dashCards .kpi .val'); await cho(500);
const ctBan = async id => (await ap('getXuatBanDetail', { idPhieu: id })).items;

console.log('1. Sửa phiếu giữ nguyên số lượng');
for (const sl of [1, 1000, 1500, 2.5, 12500.5]) {
  const x = await ap('saveXuatBan', { data: { Ngay: H, items: [{ MaHH: cap, SoLuong: sl, DonGia: 5000, ThueSuat: '8' }] } });
  await tab(p, 'xuatban'); await p.evaluate(id => openSuaPhieuXuatForm(id), x.idPhieu); await p.waitForSelector('#modalCard .itemSL'); await cho(250);
  const hien = await p.inputValue('.itemSL'), tong = await chu('#xuatItemsContainer_grand'); if (sl === 1500) await chup('1-sua-1500');
  await p.fill('#fGhiChuPhieu', 'chỉ sửa ghi chú'); await luu(); const d = (await ctBan(x.idPhieu))[0], daLuu = (await ap('getXuatBanList')).find(v => v.IDPhieu === x.idPhieu).GhiChu === 'chỉ sửa ghi chú';
  ok(daLuu && Number(hien) === sl && d.SoLuong === sl && !(await dangMo()), `phiếu bán số lượng ${sl}: hiện ${hien}, lưu ${d.SoLuong}, tổng ${tong}`); await dong();
}
{
  const s = await ap('saveSuaChua', { data: { Ngay: H, TenKH: 'A', ThietBi: 'Máy "X" 14"', TinhTrangTiepNhan: '</textarea><b>x', TienCong: 100000, TienCongThueSuat: '8', items: [{ MaHH: cap, SoLuong: 1200, DonGia: 5000, ThueSuat: '8' }] } });
  await tab(p, 'suachua'); await p.evaluate(id => openSuaPhieuSuaChuaForm(id), s.idPhieu); await p.waitForSelector('#modalCard .itemSL'); await cho(200);
  ok(await p.inputValue('.itemSL') === '1200' && await p.inputValue('#fThietBi') === 'Máy "X" 14"' && await p.inputValue('#fTinhTrang') === '</textarea><b>x', 'phiếu sửa chữa: số lượng 1200, thiết bị và mô tả có dấu nháy còn nguyên'); await p.fill('#fGhiChuPhieu', 'đã sửa'); await luu();
  ok((await ap('getSuaChuaList')).find(x => x.IDPhieu === s.idPhieu).GhiChu === 'đã sửa' && (await ap('getSuaChuaDetail', { idPhieu: s.idPhieu })).items[0].SoLuong === 1200, 'lưu lại vẫn 1200'); await dong();
  const g = await ap('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: H, MaDoiTac: kh, TenDoiTac: KHACH, MoTaCongViec: 'In', ChiPhiGiaCong: 1000, ThueSuatGiaCong: '8', items: [{ MaHH: cap, SoLuong: 2000.5, DonGia: 100, ThueSuat: '0' }] } });
  await tab(p, 'giacong'); await p.evaluate(id => openSuaPhieuGiaCongForm(id), g.idPhieu); await p.waitForSelector('#modalCard .itemSL'); await cho(200); await p.fill('#fGhiChuPhieu', 'đã sửa'); await luu();
  const gs = await ap('getGiaCongDetail', { idPhieu: g.idPhieu }), gp = (await ap('getGiaCongList')).find(x => x.IDPhieu === g.idPhieu); ok(gp.GhiChu === 'đã sửa' && gs.items[0].SoLuong === 2000.5 && gp.TenDoiTac === KHACH, 'phiếu gia công: 2000,5 và tên khách có dấu nháy còn nguyên', [gs.items[0].SoLuong, gp.TenDoiTac]); await dong();
}
console.log('2. Tên có dấu nháy');
await tab(p, 'danhmuc'); await p.evaluate(x => openEditHH(x), mh);
ok(await p.inputValue('#fTenHH') === TEN && await p.inputValue('#fDVT') === 'Cái 24"' && await p.inputValue('#fGhiChu') === 'Loại 24" viền mỏng', 'form sửa hàng hiện đủ tên, đơn vị, ghi chú'); await p.fill('#fGiaBan', '3100000'); await luu();
{ const h = (await ap('getHangHoaList')).find(x => x.MaHH === mh); ok(h.TenHH === TEN && h.DVT === 'Cái 24"' && h.GiaBan === 3100000, 'chỉ sửa giá thì tên và đơn vị không bị cắt', h); }
await tab(p, 'xuatban'); await p.click('#btnAddXuat'); await cho(200); await p.fill('#fNgay', H); await chonKhach(kh); await chonHang('Màn hình Dell');
ok(await p.inputValue('.itemHHSearch') === TEN, 'chọn hàng: tên đủ trên dòng'); await chup('2-ten-nhay'); await luu();
{ const v = (await ap('getXuatBanList', { gioiHan: 1 }))[0], d = (await ctBan(v.IDPhieu))[0]; ok(v.TenKH === KHACH && d.TenHH === TEN && d.DVT === 'Cái 24"' && v.MSTKhachHang === '0300000001', 'phiếu bán lưu đủ tên khách, tên hàng, đơn vị, MST tự điền', [v, d]); }
await tab(p, 'nhapkho'); await p.click('#btnAddNhap'); await cho(200); await p.fill('#fNgay', H); await chonKhach(ncc); await chonHang('Cáp thử');
ok(await p.innerText('.itemDonViChon option >> nth=0') === 'Cuộn 12" (1 Cuộn 12" = 300 Mét)', 'đơn vị nhập lớn có dấu nháy hiện đủ'); await luu();
{ const v = (await ap('getNhapKhoList', { gioiHan: 1 }))[0]; ok(v.TenNCC === 'NCC "Tân Phú" 1', 'phiếu nhập lưu đủ tên nhà cung cấp', v.TenNCC); }

console.log('3. MST tự điền');
await tab(p, 'xuatban'); await p.click('#btnAddXuat'); await cho(200); const mst = () => p.inputValue('#fMSTKhach');
await chonKhach(kh); const m1 = await mst(); await chonKhach(kh2); const m2 = await mst(); await chonKhach(kh3); const m3 = await mst(); ok(m1 === '0300000001' && m2 === '0300000002' && m3 === '', 'đổi khách thì MST đổi theo', [m1, m2, m3]);
await p.fill('#fMSTKhach', '0399999999'); await chonKhach(kh); ok(await mst() === '0399999999', 'số gõ tay không bị ghi đè'); await dong();

console.log('4. Thuế suất theo ngày phiếu');
const thue = (i = 0) => p.locator('#modalCard .itemThueSuat').nth(i).inputValue(), nhac = () => p.locator('#nhacThue8').count();
await p.click('#btnAddXuat'); await cho(200); await p.fill('#fNgay', '2026-12-31'); ok(await thue() === '8', 'phiếu ngày 31/12/2026: gợi ý 8%');
await p.fill('#fNgay', '2027-01-01'); ok(await thue() === '10' && !(await nhac()), 'đổi sang 01/01/2027: thành 10%');
await p.click('#modalCard button:has-text("Thêm dòng hàng")'); ok(await thue(1) === '10', 'dòng thêm sau cũng 10%');
await p.locator('.itemThueSuat').nth(0).selectOption('5'); await p.fill('#fNgay', H); ok(await thue(0) === '5' && await thue(1) === '8', 'dòng đã chọn tay thì giữ, dòng chưa đụng theo ngày');
await p.locator('.itemThueSuat').nth(1).selectOption('8'); await p.fill('#fNgay', T27); ok(await thue(1) === '8' && await nhac() === 1, 'chọn tay 8% cho phiếu 2027: giữ nhưng nhắc'); await dong();
const bg = await ap('saveBaoGia', { data: { Ngay: H, MaKH: kh, TenKH: KHACH, items: [{ MaHH: cap, SoLuong: 2000, DonGia: 5000, ThueSuat: '8' }, { MaHH: mh, SoLuong: 1, DonGia: 3000000, ThueSuat: '10' }] } });
await tab(p, 'baogia'); await p.evaluate(id => chuyenBaoGiaThanhPhieuXuat(id), bg.idPhieu); await p.waitForSelector('#xuatItemsContainer .itemSL'); await cho(300);
ok(await p.inputValue('.itemSL') === '2000' && await mst() === '0300000001', 'chốt báo giá: số lượng 2000, MST lấy từ danh mục');
await p.fill('#fNgay', T27); ok(await thue() === '8' && /Có 1 ô thuế đang để 8%/.test(await chu('#nhacThue8')), 'chốt báo giá cũ sang 2027: không tự đổi giá đã báo, có nhắc'); await p.locator('#nhacThue8').scrollIntoViewIfNeeded(); await chup('3-nhac-thue');
await p.click('#nhacThue8 button'); ok(await thue() === '10' && !(await nhac()) && /14\.300\.000/.test(await chu('#xuatItemsContainer_grand')), 'bấm "Đổi sang 10%": tổng tính lại 14.300.000', await chu('#xuatItemsContainer_grand')); await dong();
for (const [t, nut, o] of [['suachua', '#btnAddSuaChua', '#fTienCongThueSuat'], ['giacong', '#btnAddGiaCong', '#fChiPhiGCThueSuat']]) { await tab(p, t); await p.click(nut); await cho(200); await p.fill('#fNgay', T27); const a = await p.inputValue(o); await p.fill('#fNgay', H); ok(a === '10' && await p.inputValue(o) === '8', `${t}: thuế tiền công theo ngày`); await dong(); }
{ const x = await ap('saveXuatBan', { data: { Ngay: H, items: [{ MaHH: cap, SoLuong: 1, DonGia: 5000, ThueSuat: 'KCT' }] } }); await tab(p, 'xuatban'); await p.evaluate(id => openSuaPhieuXuatForm(id), x.idPhieu); await p.waitForSelector('#modalCard .itemSL'); await p.fill('#fNgay', '2026-12-19'); ok(await thue() === 'KCT', 'sửa phiếu cũ: đổi ngày không làm đổi thuế đã lưu'); await dong(); }

console.log('5. Hoá đơn XML');
const dongX = d => `<HHDVu>${Object.entries(d).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</HHDVu>`;
const xml = (so, ds, tong, them = '') => ({ name: `hd${so}.xml`, mimeType: 'text/xml', buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><HDon><DLHDon><TTChung><KHHDon>C26TAA</KHHDon><SHDon>${so}</SHDon><NLap>${H}</NLap></TTChung><NDHDon><NBan><Ten>NCC X</Ten><MST>0300000009</MST></NBan><NMua><Ten>PL</Ten><MST>0317838601</MST></NMua><DSHHDVu>${ds.map(dongX).join('')}</DSHHDVu><TToan>${tong == null ? '' : `<TgTCThue>${tong}</TgTCThue>`}${them}</TToan></NDHDon></DLHDon></HDon>`) });
const g = (ten, sl, gia, tt, them = {}) => ({ TChat: 1, THHDVu: ten, DVTinh: 'Cái', SLuong: sl, DGia: gia, ThTien: tt, TSuat: '8%', ...them }), ck = (tt, ts = '8%') => ({ TChat: 3, THHDVu: 'Chiết khấu thương mại', ThTien: tt, TSuat: ts });
const doc = f => p.evaluate(({ t, n }) => { const r = trichXuatHoaDonXML(new DOMParser().parseFromString(t, 'application/xml'), n); return { ...r, tong: r.items ? Math.round(r.items.reduce((s, i) => s + i.soLuong * i.donGia, 0) * 100) / 100 : null }; }, { t: f.buffer.toString(), n: f.name });
let r = await doc(xml(1, [g('X1', 3, 300000, 900000), ck(50000), { TChat: 4, THHDVu: 'Hàng theo hợp đồng số 5' }], 850000));
ok(r.items.length === 1 && r.tong === 850000 && !r.canhBao, 'trừ chiết khấu, bỏ dòng ghi chú: 850.000', r);
r = await doc(xml(2, [g('X1', 3, 100000, 300000), g('X2', 1, 100000, 100000, { TSuat: '10%' }), ck(-30000)], 370000)); ok(r.tong === 370000 && r.items[1].donGia === 100000, 'chiết khấu ghi số âm, chỉ trừ vào dòng cùng thuế suất', r);
r = await doc(xml(3, [g('X1', 2, 100000, 190000, { STCKhau: 10000 }), { TChat: 1, THHDVu: 'Phí giao hàng', ThTien: 50000, TSuat: '8%' }], 240000)); ok(r.tong === 240000 && r.items[1].donGia === 50000, 'chiết khấu trên dòng, dịch vụ chỉ có thành tiền', r);
r = await doc(xml(4, [g('X1', 1, 100000, 100000), g('Quà', 2, 20000, 0, { TChat: 2 })], 100000)); ok(r.tong === 100000 && r.items[1].soLuong === 2 && r.items[1].donGia === 0, 'hàng khuyến mại: vào kho 2 cái, giá 0', r);
r = await doc(xml(5, [g('X1', 1, 100000, 100000), g('Quà', 2, 20000, 40000, { TChat: 2 })], 140000)); ok(r.tong === 140000, 'khuyến mại có tính tiền theo tổng hoá đơn', r);
r = await doc(xml(6, [g('X1', 1, 100000, 100000)], 95000, '<TTCKTMai>5000</TTCKTMai>')); ok(r.tong === 95000, 'chiết khấu chỉ ghi ở phần tổng', r);
r = await doc(xml(7, [g('X1', 1, 100000, 100000)], 80000)); ok(/100\.000/.test(r.canhBao) && /80\.000/.test(r.canhBao), 'lệch tổng -> có cảnh báo', r.canhBao);
r = await doc(xml(8, [ck(50000)], -50000)); ok(/ghi tay/.test(r.loi || ''), 'hoá đơn chỉ có chiết khấu -> không tự nhập', r);
r = await doc(xml(9, [g('X1', 7, 14285.7143, 100000), g('X2', 3, 33333.3333, 100000), g('X3', 1, 100000, 100000), ck(1000)], 299000)); ok(r.tong === 299000, 'chia lẻ vẫn khớp từng đồng', r);
r = await doc(xml(10, [{ THHDVu: 'Kiểu cũ', DVTinh: 'Cái', SLuong: 2, DGia: 50000, TSuat: '8%' }], null)); ok(r.tong === 100000 && !r.canhBao, 'XML không có tính chất, thành tiền, tổng: tính như trước', r);
await tab(p, 'dongbohd'); await p.setInputFiles('#dongboXmlFiles', [xml(9001, [g('Máy quét XML', 3, 300000, 900000), ck(50000), { TChat: 4, THHDVu: 'Ghi chú giao hàng' }], 850000), xml(9002, [g('Máy quét XML', 1, 100000, 100000)], 80000)]);
await p.evaluate(() => document.getElementById('btnDocXml').click()); await cho(900); const tt = await chu('#bkParseStatus'); ok(/1 hoá đơn có chiết khấu/.test(tt) && /9002.*80\.000/.test(tt) && !/[<>]/.test(tt), 'màn hình báo có chiết khấu và hoá đơn lệch tổng', tt); await p.locator('#bkParseStatus').scrollIntoViewIfNeeded(); await chup('4-xml');
await p.evaluate(() => { document.getElementById('btnXacNhanPhanLoai').click(); document.getElementById('btnBatDauNhapBK').click(); }); await cho(300); await p.click('.xnCard [data-xn=ok]'); await cho(1500);
{ const v = (await ap('getNhapKhoList')).find(x => String(x.SoHDMuaVao) === '9001'), hs = await ap('getHangHoaList'); ok(v && v.TongTienTruocThue === 850000 && v.TongTien === 918000, 'nhập xong: phiếu 850.000 + thuế 68.000', v); ok(hs.filter(h => h.TenHH === 'Máy quét XML')[0].TonKho === 4 && !hs.some(h => /Chiết khấu|Ghi chú giao/.test(h.TenHH)), 'kho 4 cái, không sinh mặt hàng rác'); }

console.log('6. Điện thoại');
{ const m = await mo({ width: 390, height: 844 }); await m.evaluate(() => switchTab('baogia')); await cho(500); await m.evaluate(id => chuyenBaoGiaThanhPhieuXuat(id), bg.idPhieu); await m.waitForSelector('#xuatItemsContainer .itemSL'); await cho(300); await m.fill('#fNgay', T27); await cho(200); await m.locator('#nhacThue8').scrollIntoViewIfNeeded(); await m.screenshot({ path: S + '5-dt.png' });
  ok(await m.evaluate(() => { const c = document.getElementById('modalCard'); return c.scrollWidth <= c.clientWidth + 1; }) && await m.inputValue('.itemSL') === '2000', 'điện thoại: không tràn ngang, số lượng đúng'); }
ok(!loi.length, 'không có lỗi JavaScript trên trang', loi);
console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`); await br.close(); process.exit(fail ? 1 : 0);
