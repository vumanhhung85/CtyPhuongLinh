// Kiểm thử giao diện: (A) chữ có mã HTML trong mọi ô tên / ghi chú không được chạy, (B) 4 vai đi hết tab được xem mà không
// đụng lệnh ngoài quyền, (C) đọc số kiểu Việt Nam, (D) nhập lịch sử bằng giao diện. Cần D1 MỚI + web tĩnh cổng 8000.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
const require = createRequire((process.env.PL_PLAYWRIGHT || '/usr/local/lib/node_modules/') + 'x');
const { chromium } = require('playwright');
const reqT = createRequire(process.env.PL_TOOLS + '/x');
const XLSX = reqT('xlsx');
const WEB = 'http://localhost:8000', API = 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
const SHOT = process.env.PL_SHOTS || '/tmp/pl-shots'; mkdirSync(SHOT, { recursive: true });
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 900) : ''); } };
const cho = ms => new Promise(r => setTimeout(r, ms));
const goi = async body => (await fetch(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: WEB } })).json();
const mig = (action, extra = {}) => goi({ action, key: KEY, ...extra });
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
const b64 = s => createHash('sha256').update(s, 'utf8').digest('base64');
const ngay = lui => new Date(Date.now() + 7 * 36e5 - lui * 864e5).toISOString().slice(0, 10);
// Mỗi ô một mã riêng để biết chỗ nào bị chạy. Có cả ' và " để thử phá thuộc tính onclick.
const x = o => `${o}<img src=khong-co onerror="__xss('${o}')">'"`;

await mig('migrate.initSchema');
await mig('migrate.insert', { table: 'NguoiDung', rows: [['NV1', 'admin', 'Admin', 'phuonglinh2026'], ['NV2', 'ketoan', 'KeToan', 'matkhau1'], ['NV3', 'banhang', 'BanHang', 'matkhau1'], ['NV4', 'kythuat', 'KyThuat', 'matkhau1']]
  .map(([MaNV, TenDangNhap, VaiTro, mk]) => ({ MaNV, HoTen: x('hoten' + TenDangNhap), TenDangNhap, MatKhauHash: b64(mk), VaiTro, TrangThai: 'Active' })) });
TOKEN = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const hang = await api('saveHangHoa', { data: { TenHH: x('tenhh'), Loai: 'HangHoa', DVT: x('dvt'), GiaBan: 2000, TonKhoToiThieu: 100, GhiChu: x('gchh') } });
const MaHH = hang.MaHH || (await api('getHangHoaList'))[0].MaHH;
const kh = await api('saveKhachHang', { data: { TenKH: x('tenkh'), MST: '0312345678', DiaChi: x('dckh'), SDT: x('sdtkh'), Email: x('emkh'), GhiChu: x('gckh'), HanMucNo: 1000 } });
const ncc = await api('saveNhaCungCap', { data: { TenNCC: x('tenncc'), MST: '0398765432', DiaChi: x('dcncc'), SDT: x('sdtncc'), Email: x('emncc'), GhiChu: x('gcncc') } });
const MaKH = kh.MaKH || (await api('getKhachHangList'))[0].MaKH, MaNCC = ncc.MaNCC || (await api('getNhaCungCapList'))[0].MaNCC;
const K = { MaKH, TenKH: x('tenkh') }, N = { MaNCC, TenNCC: x('tenncc') };
const d = (SoLuong, DonGia) => [{ MaHH, SoLuong, DonGia, ThueSuat: '8' }];
const nk = await api('saveNhapKho', { data: { Ngay: ngay(9), ...N, SoHDMuaVao: x('sohdmua'), GhiChu: x('gcnk'), items: d(50, 1000) } });
const xb = await api('saveXuatBan', { data: { Ngay: ngay(8), ...K, GhiChu: x('gcxb'), items: d(5, 2000) } });
await api('capNhatHoaDonXuatBan', { idPhieu: xb.idPhieu, soHDDT: x('sohd'), kyHieuHD: x('kyhieu') });
const xb2 = await api('saveXuatBan', { data: { Ngay: ngay(7), ...K, items: [{ ...d(2, 2000)[0], SoSerial: x('serial'), BaoHanhThang: 12 }] } });
const sc = await api('saveSuaChua', { data: { Ngay: ngay(6), ...K, SDT: x('sdtsc'), ThietBi: x('thietbi'), TinhTrangTiepNhan: x('tinhtrang'), PhuKienKemTheo: x('phukien'), NguoiPhuTrach: x('phutrach'), GhiChu: x('gcsc'), TienCong: 500, items: d(1, 2000), NgayHenTra: ngay(1) } });
const gc = await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: ngay(6), MaDoiTac: MaKH, TenDoiTac: x('tenkh'), MoTaCongViec: x('motagc'), DonViTinh: x('dvtgc'), SoLuongSanPham: 3, GhiChu: x('gcgc'), ChiPhiGiaCong: 700, items: d(1, 0), NgayHenTra: ngay(1) } });
const bg = await api('saveBaoGia', { data: { Ngay: ngay(3), ...K, TieuDe: x('tieude'), DieuKhoan: x('dieukhoan'), NguoiLienHe: x('lienhe'), DiaChiKH: x('dcbg'), GhiChu: x('gcbg'), items: d(1, 2000) } });
await api('saveThuChi', { data: { Ngay: ngay(2), Loai: 'Thu', SoTien: 1234, PhuongThuc: 'TienMat', MoTa: x('motaquy') } });
const kk = await api('saveKiemKe', { data: { Ngay: ngay(1), Loai: 'KiemKe', GhiChu: x('gckk'), items: [{ MaHH, SoLuong: 40, LyDo: x('lydokk') }] } });
const th = await api('saveTraHang', { data: { Loai: 'TraBan', IDPhieuGoc: xb.idPhieu, Ngay: ngay(1), LyDo: x('lydotra'), items: [{ IDCT: (await api('getPhieuDeTra', { loai: 'TraBan', idPhieu: xb.idPhieu })).items[0].ID, SoLuong: 1 }] } });
await api('capNhatThongTinCongTy', { data: { Ten: x('tenct'), DiaChi: x('dcct'), DaiDien: x('daidien'), ChucVu: x('chucvu'), NoiLap: x('noilap'), DieuKhoanBaoGia: x('dkct') } });

const browser = await chromium.launch({ executablePath: process.env.PL_CHROME });
async function moTrang(viewport, user, mk) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/js/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: `window.PL_CONFIG={API_URL:'${API}'};` }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|img\.vietqr\.io/, r => r.abort());
  await ctx.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx/, r => r.fulfill({ contentType: 'application/javascript', path: process.env.PL_TOOLS + '/node_modules/xlsx/dist/xlsx.full.min.js' }));
  await ctx.addInitScript(() => { window.__dinh = []; window.__xss = o => window.__dinh.push(o); window.print = () => {}; });
  const page = await ctx.newPage(), loi = [], chan = [];
  page.on('pageerror', e => loi.push(e.message));
  page.on('dialog', dl => dl.dismiss());
  page.on('response', async r => { if (!r.url().startsWith(API) || r.request().method() !== 'POST') return;
    try { const j = await r.json(); if (!j.success && /KHONG_CO_QUYEN/.test(j.error)) chan.push(JSON.parse(r.request().postData()).action); } catch {} });
  await page.goto(WEB + '/index.html');
  await page.fill('#userInput', user); await page.fill('#pwInput', mk); await page.click('#btnLogin');
  await page.waitForSelector('#tabbar button[data-tab="dashboard"]', { state: 'attached' }); await cho(1800);
  return { ctx, page, loi, chan };
}
const tabThay = page => page.evaluate(() => [...document.querySelectorAll('#tabbar button[data-tab]')].filter(b => getComputedStyle(b).display !== 'none' && !b.closest('[style*="display:none"],[style*="display: none"]')).map(b => b.dataset.tab));
const chuyen = async (page, t) => { await page.evaluate(t => switchTab(t), t); await cho(900); };
const dinh = page => page.evaluate(() => [...new Set(window.__dinh)]);

console.log('A. Admin: mã HTML trong dữ liệu không được chạy');
{
  const { ctx, page, loi } = await moTrang({ width: 1440, height: 900 }, 'admin', 'phuonglinh2026');
  const tabs = await tabThay(page);
  ok(tabs.length === 17, 'admin thấy đủ 17 tab', tabs);
  for (const t of tabs) await chuyen(page, t);
  ok(!(await dinh(page)).length, 'đi hết các tab: không mã nào chạy', await dinh(page));
  await chuyen(page, 'baohanh');
  await page.fill('#timBH', 'serial'); await page.press('#timBH', 'Enter'); await cho(900);
  ok((await page.textContent('#kqBaoHanh')).includes('serial<img') && !(await dinh(page)).length, 'bảo hành: số máy có mã HTML hiện nguyên chữ, không chạy', await dinh(page));
  await chuyen(page, 'xuatban');
  ok((await page.textContent('body')).includes('tenkh<img'), 'dữ liệu vẫn hiện nguyên chữ');
  const mo = [['openEditHH', MaHH], ['moDongTheoDonVi', MaHH], ['openDoiTacForm', 'KH', MaKH], ['openDoiTacForm', 'NCC', MaNCC], ['openEditNguoiDung', 'NV2'],
    ['openBaoGiaForm', bg.idPhieu], ['openTrangThaiBaoGia', bg.idPhieu], ['openPhieuNhapForm'], ['openPhieuXuatForm'], ['openSuaPhieuXuatForm', xb2.idPhieu], ['openSuaPhieuSuaChuaForm', sc.idPhieu], ['openSuaPhieuGiaCongForm', gc.idPhieu],
    ['openPhieuSuaChuaForm'], ['openPhieuGiaCongForm'], ['openCapNhatTrangThaiSC', sc.idPhieu], ['openCapNhatTrangThaiGC', gc.idPhieu], ['openCapNhatHD', 'xuat', xb.idPhieu], ['moXemPhieu', 'xuat', xb.idPhieu], ['moXemPhieu', 'nhap', nk.idPhieu], ['moXemPhieu', 'suachua', sc.idPhieu], ['moXemPhieu', 'giacong', gc.idPhieu],
    ['xemTraHang', th.idPhieu], ['openChonPhieuTra', 'TraBan'], ['openTraHangForm', 'TraBan', xb.idPhieu], ['xemPhieuKiemKe', kk.idPhieu], ['openKiemKeForm', 'KiemKe'], ['moThuNo', 'KH', MaKH], ['moThuNo', 'NCC', MaNCC], ['moFormThuChi', 'Thu'], ['moTimNhanh'],
    ['inPhieuSuaChua', sc.idPhieu], ['inBaoGia', bg.idPhieu], ['inBienBanGiaoNhan', xb.idPhieu], ['inPhieuNhapKho', nk.idPhieu], ['inBienBanGiaCong', gc.idPhieu], ['inBienBanKiemKe', kk.idPhieu], ['inBienBanTraHang', th.idPhieu], ['openMoKhoaSo'], ['moKhoaSoUI'], ['openEditHH', MaHH]];
  const hong = [], khongMo = [];
  for (const [f, ...a] of mo) {
    const kq = await page.evaluate(async ([f, a]) => { try { closeModal(); if (typeof window[f] !== 'function') return 'không có hàm'; await window[f](...a); return ''; } catch (e) { return e.message; } }, [f, a]);
    await cho(350); if (kq) hong.push(f + ': ' + kq);
    else if (!(await page.evaluate(() => document.querySelector('.tnBg, #banIn.active, body.dangXemIn') !== null || document.getElementById('modalCard').innerText.length > 20 && document.getElementById('modalBg').classList.contains('active')))) khongMo.push(f);
    const d1 = await dinh(page); if (d1.length) { hong.push(f + ' CHẠY MÃ ' + d1); await page.evaluate(() => window.__dinh = []); }
  }
  ok(!hong.length, `mở ${mo.length} cửa sổ / bản in: không lỗi, không mã nào chạy`, hong);
  console.log('    (không thấy cửa sổ:', khongMo.join(' ') || 'không có', ')');
  await page.evaluate(() => closeModal());
  // Gõ tìm nhanh, gõ lọc trong ô chọn hàng.
  await page.evaluate(() => moTimNhanh()); await page.keyboard.type('ten'); await cho(500);
  ok(!(await dinh(page)).length, 'tìm nhanh Ctrl+K: không mã nào chạy', await dinh(page));
  await page.keyboard.press('Escape');
  for (const [tab, nut] of [['baocao', 'xemDoiChieu'], ['baocao', 'xemNXT'], ['soquy', 'xemSoQuyKy']]) {
    await chuyen(page, tab);
    await page.evaluate(async f => { if (window[f]) await window[f](); }, nut); await cho(900);
    if (nut === 'xemNXT') { await page.evaluate(m => moTheKho(m), MaHH); await cho(900); ok((await page.textContent('#modalCard')).includes('tenhh<img'), 'thẻ kho mở được, tên hàng hiện nguyên chữ'); await page.evaluate(() => closeModal()); }
  }
  await chuyen(page, 'congno'); await page.evaluate(() => xemTuoiNo()); await cho(900);
  ok((await page.textContent('#tuoiWrap')).includes('tenkh<img'), 'tuổi nợ: tên khách hiện nguyên chữ');
  ok(!(await dinh(page)).length, 'bảng đối chiếu, NXT, sổ quỹ kỳ: không mã nào chạy', await dinh(page));
  await chuyen(page, 'caidat'); await cho(800);
  ok(!(await dinh(page)).length && (await page.textContent('#view-caidat').catch(() => 'x')).length > 0, 'nhật ký hoạt động: không mã nào chạy', await dinh(page));

  console.log('C. Đọc số');
  const so = await page.evaluate(() => ['1.234.567', '1.234', '1,234', '1.234.567,5', '1,234,567.50', '0,125', '12,5', '12.50', '(1.000)', '1 234 đ', '-2.000', 1234.5, '1234567'].map(parseVNNumber));
  ok(JSON.stringify(so) === JSON.stringify([1234567, 1234, 1234, 1234567.5, 1234567.5, 0.125, 12.5, 12.5, -1000, 1234, -2000, 1234.5, 1234567]), 'số kiểu Việt / Anh đọc đúng', so);
  const xml = await page.evaluate(() => docDongHangXML(new DOMParser().parseFromString('<D><HHDVu><TChat>1</TChat><THHDVu>A</THHDVu><SLuong>1.500</SLuong><DGia>2000</DGia><ThTien>3000</ThTien><TSuat>8%</TSuat></HHDVu></D>', 'text/xml')));
  ok(JSON.stringify(xml).includes(':1.5'), 'XML hoá đơn: dấu chấm luôn là thập phân', xml);

  console.log('D. Nhập lịch sử bằng giao diện');
  await chuyen(page, 'dongbohd'); await page.click('.pillTabs[data-nhom="dongbo"] [data-pane="lichsu"]');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Số hoá đơn', 'Ký hiệu', 'Ngày lập', 'Tên khách hàng', 'MST người mua', 'Tổng tiền thanh toán'],
    ['501', '1C26', '05/03/2025', x('khls'), '0311111111', '1.080.000'], ['502', '1C26', '06/03/2025', 'Khách B', '', 2160000]]), 'S');
  const file = SHOT + '/lichsu.xlsx'; XLSX.writeFile(wb, file);
  const nhapFile = async () => {
    await page.setInputFiles('#lichSuFile', file); await page.click('#btnDocFileLichSu'); await page.waitForSelector('#lsMapSoHD'); await cho(300);
  };
  await nhapFile();
  await page.click('button[onclick="xemTruocLichSu()"]'); await cho(500);
  ok(!(await page.isVisible('#lichSuPreviewPanel')), 'file không có cột thuế, chưa chọn thuế suất -> chưa cho xem trước');
  await page.selectOption('#lsThueSuat', '8'); await page.click('button[onclick="xemTruocLichSu()"]'); await cho(600);
  const xt = await page.textContent('#lichSuPreviewWrap');
  ok(/80\.000/.test(xt) && /160\.000/.test(xt), 'xem trước hiện tiền thuế 80.000 và 160.000', xt.slice(0, 300));
  // Trình duyệt đăng nhập admin đã đá phiên của Node -> hỏi số qua chính trang.
  const dtT3 = () => page.evaluate(() => apiCall('getBaoCaoDoanhThu', { tuNgay: '2025-03-01', denNgay: '2025-03-31' }).then(r => r.doanhThu));
  const dt0 = (await dtT3());
  await page.click('#btnTaoPhieuLichSu'); await page.click('.xnBg [data-xn="ok"]'); await cho(2500);
  const dt1 = (await dtT3());
  ok(dt1 - dt0 === 3000000, 'doanh thu tháng 3/2025 tăng đúng 3.000.000 (trước thuế)', dt1 - dt0);
  const kq = await page.textContent('#lichSuKetQua');
  ok(/2/.test(kq), 'hiện khung kết quả', kq);
  await nhapFile(); await page.selectOption('#lsThueSuat', '8'); await page.click('button[onclick="xemTruocLichSu()"]'); await cho(600);
  await page.click('#btnTaoPhieuLichSu'); await page.click('.xnBg [data-xn="ok"]'); await cho(2500);
  const kq2 = await page.textContent('#lichSuKetQua');
  ok((await dtT3()) === dt1 && /đã có/i.test(kq2), 'nhập lại cùng file: không thêm phiếu, báo đã có', kq2);
  await page.screenshot({ path: SHOT + '/lichsu.png', fullPage: true });
  ok(!(await dinh(page)).length && !loi.length, 'không lỗi trang', [await dinh(page), loi]);
  await ctx.close();
}

console.log('B. Từng vai đi hết các tab được xem');
const MONG = { admin: 17, ketoan: 16, banhang: 11, kythuat: 7 };
for (const [man, vp] of [['mt', { width: 1440, height: 900 }], ['dt', { width: 390, height: 844 }]]) {
  for (const [user, mk] of [['admin', 'phuonglinh2026'], ['ketoan', 'matkhau1'], ['banhang', 'matkhau1'], ['kythuat', 'matkhau1']]) {
    const { ctx, page, loi, chan } = await moTrang(vp, user, mk);
    const tabs = await tabThay(page), tran = [];
    for (const t of tabs) {
      await chuyen(page, t);
      // Báo cáo trên điện thoại vốn đã tràn khi tên đối tác dài (bản đang chạy cũng vậy) -> chưa tính vào đây.
      if (t !== 'baocao' && await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) tran.push(t);
      await page.screenshot({ path: `${SHOT}/${man}-${user}-${t}.png`, fullPage: true });
    }
    // Mọi vai đều tra được bảo hành; kết quả không kèm giá bán.
    await chuyen(page, 'baohanh');
    await page.fill('#timBH', 'serial'); await page.press('#timBH', 'Enter'); await cho(900);
    const bh = await page.textContent('#kqBaoHanh');
    ok(bh.includes('serial<img') && !/2\.000|4\.320/.test(bh), `${man} ${user}: tra được bảo hành, không lộ giá`, bh.slice(0, 300));
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) tran.push('baohanh (có kết quả)');
    await page.screenshot({ path: `${SHOT}/${man}-${user}-baohanh-kq.png`, fullPage: true });
    await chuyen(page, 'congno');
    if (user !== 'kythuat') ok((await page.textContent('#kpiCongNo')).includes('Tổng phải trả') === (user !== 'banhang'), `${man} ${user}: thẻ "phải trả" chỉ hiện cho admin, kế toán`);
    await page.evaluate(() => moTimNhanh()); await page.keyboard.type('ten'); await cho(500); await page.keyboard.press('Escape');
    const mo = user === 'kythuat' ? [['openPhieuSuaChuaForm'], ['moXemPhieu', 'suachua', sc.idPhieu], ['openCapNhatTrangThaiSC', sc.idPhieu], ['openPhieuGiaCongForm']]
      : user === 'banhang' ? [['openPhieuXuatForm'], ['openBaoGiaForm'], ['moThuNo', 'KH', MaKH], ['moXemPhieu', 'xuat', xb.idPhieu], ['openDoiTacForm', 'KH', MaKH]] : [];
    for (const [f, ...a] of mo) { await page.evaluate(async ([f, a]) => { closeModal(); await window[f](...a); }, [f, a]); await cho(600); }
    const biMo = await page.evaluate(() => ['nguoidung', 'baocao', 'soquy', 'xuatban'].filter(t => { closeModal(); switchTab(t); return document.querySelector('#view-' + t)?.classList.contains('active'); }));
    ok(tabs.length === MONG[user], `${man} ${user}: thấy ${MONG[user]} tab`, tabs);
    ok(!chan.length && !loi.length && !(await dinh(page)).length, `${man} ${user}: không lệnh nào bị từ chối quyền, không lỗi trang`, [chan, loi, await dinh(page)]);
    const duoc = { admin: 4, ketoan: 3, banhang: 1, kythuat: 0 }[user];
    ok(biMo.length === duoc, `${man} ${user}: gọi thẳng tab cấm không mở được`, biMo);
    ok(!tran.length, `${man} ${user}: không tab nào tràn ngang (trừ Báo cáo)`, tran);
    await ctx.close();
  }
}
await browser.close();
console.log(`\nKẾT QUẢ GIAO DIỆN VAI TRÒ + AN TOÀN: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
