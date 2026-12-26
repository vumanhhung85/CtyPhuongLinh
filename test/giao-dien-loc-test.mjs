// Kiểm thử giao diện: ô tìm ở Sửa chữa / Gia công / Sổ quỹ / Kiểm kê, hỏi lại khi bấm ra ngoài lúc đang gõ dở,
// Báo cáo trên điện thoại không tràn ngang khi tên đối tác dài. Cần D1 MỚI + web tĩnh cổng 8000.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire((process.env.PL_PLAYWRIGHT || '/usr/local/lib/node_modules/') + 'x');
const { chromium } = require('playwright');
const WEB = 'http://localhost:8000', API = 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0, TOKEN = '';
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 500) : ''); } };
const cho = ms => new Promise(r => setTimeout(r, ms));
const goi = async body => (await fetch(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: WEB } })).json();
async function api(action, extra = {}) { const r = await goi({ action, token: TOKEN, ...extra }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; }
const ngay = lui => new Date(Date.now() + 7 * 36e5 - lui * 864e5).toISOString().slice(0, 10);

await goi({ action: 'migrate.initSchema', key: KEY });
await goi({ action: 'migrate.insert', key: KEY, table: 'NguoiDung', rows: [{ MaNV: 'NV1', HoTen: 'Quản trị', TenDangNhap: 'admin', MatKhauHash: createHash('sha256').update('phuonglinh2026').digest('base64'), VaiTro: 'Admin', TrangThai: 'Active' }] });
TOKEN = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const DAI = 'CÔNG TY TRÁCH NHIỆM HỮU HẠN THƯƠNG MẠI DỊCH VỤ KỸ THUẬT CÔNG NGHỆ ';
await api('saveKhachHang', { data: { TenKH: DAI + 'ĐẠI PHÁT' } });
await api('saveNhaCungCap', { data: { TenNCC: DAI + 'HOÀNG GIA' } });
const kh = (await api('getKhachHangList'))[0], ncc = (await api('getNhaCungCapList'))[0];
await api('saveHangHoa', { data: { TenHH: 'Cáp mạng', Loai: 'HangHoa', DVT: 'Mét', GiaBan: 5000 } });
const MaHH = (await api('getHangHoaList'))[0].MaHH;
const d = [{ MaHH, SoLuong: 1, DonGia: 5000, ThueSuat: '8' }];
await api('saveNhapKho', { data: { Ngay: ngay(9), MaNCC: ncc.MaNCC, TenNCC: ncc.TenNCC, items: [{ MaHH, SoLuong: 100, DonGia: 3000, ThueSuat: '8' }] } });
await api('saveXuatBan', { data: { Ngay: ngay(1), MaKH: kh.MaKH, TenKH: kh.TenKH, items: d } });
for (const [ten, tb] of [['Anh Bình', 'Laptop Dell'], ['Chị Hoa', 'Máy in Canon']]) await api('saveSuaChua', { data: { Ngay: ngay(2), TenKH: ten, ThietBi: tb, TienCong: 100000, items: [] } });
for (const viec of ['In tem nhãn', 'Hàn bảng mạch']) await api('saveGiaCong', { data: { Loai: 'NhanGiaCongChoKhach', Ngay: ngay(2), TenDoiTac: 'Khách lẻ', MoTaCongViec: viec, ChiPhiGiaCong: 100000, items: [] } });
for (const [MoTa, SoTien] of [['Tiền điện tháng 12', 1250000], ['Mua văn phòng phẩm', 90000]]) await api('saveThuChi', { data: { Ngay: ngay(1), Loai: 'Chi', SoTien, PhuongThuc: 'TienMat', MoTa } });
for (const GhiChu of ['Đếm kho quý 4', 'Đếm lại kệ cáp']) await api('saveKiemKe', { data: { Ngay: ngay(0), Loai: 'KiemKe', GhiChu, items: [{ MaHH, SoLuong: GhiChu.includes('kệ') ? 97 : 98 }] } });

const browser = await chromium.launch({ executablePath: process.env.PL_CHROME });
async function moTrang(viewport) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/js/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: `window.PL_CONFIG={API_URL:'${API}'};` }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|img\.vietqr\.io|cdnjs/, r => r.abort());
  const page = await ctx.newPage(), loi = [];
  page.on('pageerror', e => loi.push(e.message));
  await page.goto(WEB + '/index.html');
  await page.fill('#userInput', 'admin'); await page.fill('#pwInput', 'phuonglinh2026'); await page.click('#btnLogin');
  await page.waitForSelector('#dashCards .kpi .val'); await cho(500);
  return { ctx, page, loi };
}
const chuyen = async (page, t) => { await page.evaluate(t => switchTab(t), t); await cho(900); };
const dong = (page, id) => page.locator(`#${id} tbody tr`).count();

console.log('1. Ô tìm');
{
  const { ctx, page, loi } = await moTrang({ width: 1366, height: 768 });
  for (const [tab, o, bang, go, con] of [['suachua', 'timSC', 'suaChuaTableWrap', 'canon', 'Chị Hoa'], ['giacong', 'timGC', 'giaCongTableWrap', 'han bang', 'Hàn bảng mạch'],
    ['soquy', 'timQuy', 'soQuyTableWrap', 'tien dien', 'Tiền điện'], ['soquy', 'timQuy', 'soQuyTableWrap', '90.000', 'văn phòng phẩm'], ['kiemke', 'timKK', 'kiemKeTableWrap', 'ke cap', 'Đếm lại kệ cáp']]) {
    await chuyen(page, tab); await page.fill('#' + o, '');
    const truoc = await dong(page, bang);
    await page.fill('#' + o, go); await cho(200);
    const sau = await dong(page, bang), chu = await page.textContent('#' + bang);
    ok(truoc >= 2 && sau === 1 && chu.includes(con), `${tab}: gõ "${go}" còn đúng 1 dòng`, [truoc, sau]);
    await page.fill('#' + o, 'khongcogi'); await cho(200);
    const trong = await page.textContent('#' + bang);
    ok(trong.includes('Không có kết quả khớp'), `${tab}: không khớp thì báo rõ`);
    if (tab === 'suachua' || tab === 'giacong') ok(trong.includes('Xem toàn bộ lịch sử'), `${tab}: nhắc là mới tìm trong phiếu gần đây`);
    await page.click('#' + bang + ' button', { timeout: 3000 }).catch(() => {}); await cho(300);
    ok(await page.inputValue('#' + o) === '' && await dong(page, bang) === truoc, `${tab}: bấm "Xoá bộ lọc" hiện lại đủ`);
  }
  console.log('2. Bấm ra ngoài khi đang gõ dở');
  const moForm = async () => { await chuyen(page, 'xuatban'); await page.click('#btnAddXuat'); await cho(400); };
  const conMo = () => page.locator('#modalBg.active').count(), hoi = () => page.locator('.xnCard').count();
  await moForm(); await page.mouse.click(8, 400); await cho(300);
  ok(await conMo() === 0 && await hoi() === 0, 'chưa gõ gì: bấm ra ngoài đóng ngay');
  await moForm(); await page.fill('#fGhiChuPhieu', 'đang gõ dở'); await page.mouse.click(8, 400); await cho(400);
  ok(await conMo() === 1 && await hoi() === 1, 'đã gõ: hỏi lại');
  await page.click('.xnCard [data-xn=huy]'); await cho(400);
  ok(await conMo() === 1 && await page.inputValue('#fGhiChuPhieu') === 'đang gõ dở', '"Quay lại nhập tiếp" giữ nguyên nội dung');
  await page.mouse.click(8, 400); await cho(400); await page.click('.xnCard [data-xn=ok]'); await cho(400);
  ok(await conMo() === 0, '"Đóng, bỏ nội dung" thì đóng');
  await moForm(); await page.fill('#fGhiChuPhieu', 'x'); await page.keyboard.press('Escape'); await cho(400);
  ok(await hoi() === 1, 'phím Esc vẫn hỏi như cũ');
  ok(!loi.length, 'không lỗi trang', loi);
  await ctx.close();
}
console.log('3. Điện thoại, tên đối tác dài');
{
  const { ctx, page, loi } = await moTrang({ width: 390, height: 844 });
  for (const tab of ['baocao', 'suachua', 'giacong', 'soquy', 'kiemke', 'congno', 'doitac']) {
    await chuyen(page, tab); await cho(400);
    const tran = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(tran <= 1, `${tab}: không tràn ngang`, tran);
    if (process.env.PL_SHOTS) await page.screenshot({ path: `${process.env.PL_SHOTS}/g3-dt-${tab}.png`, fullPage: true });
  }
  ok(!loi.length, 'không lỗi trang', loi);
  await ctx.close();
}
console.log('4. Cột dính không che bảng');
for (const [ten, viewport] of [['điện thoại', { width: 390, height: 844 }], ['máy tính hẹp', { width: 1000, height: 700 }]]) {
  const { ctx, page, loi } = await moTrang(viewport);
  for (const [tab, bang] of [['suachua', 'suaChuaTableWrap'], ['xuatban', 'xuatTableWrap'], ['nhapkho', 'nhapTableWrap']]) {
    await chuyen(page, tab);
    const r = await page.evaluate(id => {
      const w = document.getElementById(id), o = w.getBoundingClientRect();
      const dinh = [...w.querySelectorAll('tbody tr:first-child td')].filter(td => getComputedStyle(td).position === 'sticky');
      const che = dinh.reduce((s, td) => s + td.offsetWidth, 0);
      const nut = w.querySelector('tbody tr:first-child td.rowActions');
      const coDinhPhai = getComputedStyle(nut).position === 'sticky';
      w.scrollLeft = w.scrollWidth; const n = nut.getBoundingClientRect(); w.scrollLeft = 0;
      return { ty: che / w.clientWidth, coDinhPhai, keoToiDuocNut: n.right <= o.right + 2 };
    }, bang);
    ok(r.ty <= 0.66 && r.keoToiDuocNut, `${ten} ${tab}: cột dính không quá 2/3 bảng, vẫn kéo tới được nút`, r);
    if (ten === 'máy tính hẹp') ok(r.coDinhPhai, `${ten} ${tab}: nút chức năng vẫn dính mép phải`, r);
    if (process.env.PL_SHOTS) await page.screenshot({ path: `${process.env.PL_SHOTS}/g3-cot-${viewport.width}-${tab}.png` });
  }
  ok(!loi.length, 'không lỗi trang', loi);
  await ctx.close();
}
await browser.close();
console.log(`\nKẾT QUẢ GIAO DIỆN TÌM + BIỂU MẪU: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
