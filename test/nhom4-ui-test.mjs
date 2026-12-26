// Kiểm thử giao diện nhóm 4: bấm đúp Lưu, sửa phiếu nhập, thu tiền khi bán, trùng MST, bảo hành, gán chuyển khoản, lãi ròng. Cần D1 MỚI + web tĩnh cổng 8000.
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
await goi({ action: 'migrate.insert', key: KEY, table: 'NguoiDung', rows: [{ MaNV: 'NV1', HoTen: 'Quản trị', TenDangNhap: 'admin', MatKhauHash: createHash('sha256').update('phuonglinh2026').digest('base64'), VaiTro: 'Admin', TrangThai: 'Active' }, { MaNV: 'NV2', HoTen: 'Kiểm thử', TenDangNhap: 'kiemthu', MatKhauHash: createHash('sha256').update('phuonglinh2026').digest('base64'), VaiTro: 'Admin', TrangThai: 'Active' }] });
// Mỗi tài khoản 1 phiên: phần gọi API dùng tài khoản riêng để không đá trình duyệt ra.
TOKEN = (await goi({ action: 'login', tenDangNhap: 'kiemthu', password: 'phuonglinh2026' })).token;
const DAI = 'CÔNG TY TRÁCH NHIỆM HỮU HẠN THƯƠNG MẠI DỊCH VỤ KỸ THUẬT CÔNG NGHỆ ';
await api('saveKhachHang', { data: { TenKH: DAI + 'ĐẠI PHÁT' } });
await goi({ action: 'migrate.insert', key: KEY, table: 'Config', rows: [{ Key: 'SePayWebhookSecret', Value: 'bi-mat' }] });
await api('saveHangHoa', { data: { TenHH: 'Camera IP', Loai: 'HangHoa', DVT: 'Cái', GiaBan: 900000, BaoHanhThang: 12 } });
await api('saveNhaCungCap', { data: { TenNCC: 'NCC Một' } });
await api('saveKhachHang', { data: { TenKH: 'Khách Một', SDT: '0900111222', MST: '0312345678' } });
const cam = (await api('getHangHoaList')).find(h => h.TenHH === 'Camera IP'), ncc = (await api('getNhaCungCapList'))[0], kh = (await api('getKhachHangList')).find(k => k.TenKH === 'Khách Một');
const nk = await api('saveNhapKho', { data: { Ngay: ngay(3), MaNCC: ncc.MaNCC, TenNCC: ncc.TenNCC, items: [{ MaHH: cam.MaHH, SoLuong: 10, DonGia: 500000, ThueSuat: '0' }] } });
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
const chonHang = async (page, hop, chu) => { await page.fill(`#${hop} .itemHHSearch`, chu); await page.locator(`#${hop} .hhComboItem`).first().dispatchEvent('mousedown'); await cho(400); };
const chuModal = page => page.locator('#modalCard').innerText();
const dongY = async page => { await page.locator('.hopXacNhan button, #hopXacNhan button').last().click(); await cho(700); };
const hoiDap = page => page.evaluate(() => { const h = [...document.querySelectorAll('[role="alertdialog"]')].pop(); return h ? h.innerText : ''; });
const bam = async (page, chu) => { await page.locator('[role="alertdialog"] button', { hasText: chu }).click(); await cho(800); };

for (const [ten, vp] of [['máy tính', { width: 1440, height: 900 }], ['điện thoại', { width: 390, height: 844 }]]) {
  console.log('— ' + ten);
  const mt = ten === 'máy tính';
  const { ctx, page, loi } = await moTrang(vp);
  const anh = async n => { if (process.env.PL_SHOTS) await page.screenshot({ path: `${process.env.PL_SHOTS}/${mt ? 'pc' : 'dt'}_${n}.png` }); };
  const khongTran = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('#modalCard')].every(m => m.scrollWidth <= m.clientWidth + 1));

  // bấm đúp Lưu
  await chuyen(page, 'doitac'); await page.click('#btnAddKH'); await page.fill('#fTenDT', 'Bấm Đúp ' + ten);
  await page.locator('#modalCard .modalActions .btn:not(.secondary)').dblclick(); await cho(1500);
  ok((await api('getKhachHangList')).filter(k => k.TenKH === 'Bấm Đúp ' + ten).length === 1, 'bấm đúp Lưu chỉ tạo 1 khách');
  await chuyen(page, 'danhmuc'); await page.click('#btnAddHH'); await page.fill('#fTenHH', 'Hàng Đúp ' + ten); await page.fill('#fDVT', 'Cái');
  await page.locator('#modalCard .modalActions .btn:not(.secondary)').dblclick(); await cho(1500);
  ok((await api('getHangHoaList')).filter(k => k.TenHH === 'Hàng Đúp ' + ten).length === 1, 'bấm đúp Lưu chỉ tạo 1 mặt hàng');

  // trùng MST
  await chuyen(page, 'doitac'); await page.click('#btnAddKH'); await page.fill('#fTenDT', 'Trùng ' + ten); await page.fill('#fMSTDT', '312345678');
  await page.locator('#modalCard .modalActions .btn:not(.secondary)').click(); await cho(900);
  ok(/Trùng mã số thuế/.test(await hoiDap(page)) && /Khách Một/.test(await hoiDap(page)), 'trùng MST: hỏi lại, nêu tên khách đang có', await hoiDap(page));
  await anh('mst'); await bam(page, 'Quay lại sửa');
  ok(await page.locator('#fTenDT').inputValue() === 'Trùng ' + ten && !(await api('getKhachHangList')).some(k => k.TenKH === 'Trùng ' + ten), 'quay lại: còn nguyên biểu mẫu, chưa lưu');
  await page.locator('#modalCard .modalActions .btn:not(.secondary)').click(); await cho(900); await bam(page, 'Vẫn lưu');
  ok((await api('getKhachHangList')).some(k => k.TenKH === 'Trùng ' + ten), 'xác nhận thì lưu được');

  // sửa phiếu nhập
  await chuyen(page, 'nhapkho'); await page.locator(`button[title="Sửa phiếu"][onclick*="${nk.idPhieu}"]`).click(); await cho(900);
  const gia = mt ? '600.000' : '700.000';
  ok(await page.locator('#nhapItemsContainer .itemSL').inputValue() === '10' && await page.locator('#fDoiTac').inputValue() === ncc.MaNCC, 'biểu mẫu sửa điền sẵn phiếu cũ');
  await page.fill('#nhapItemsContainer .itemGia', gia); await anh('suanhap'); ok(await khongTran(), 'biểu mẫu sửa phiếu nhập không tràn ngang');
  await page.click('#btnLuuNhap'); await cho(1500);
  ok((await api('getNhapKhoList')).find(p => p.IDPhieu === nk.idPhieu).TongTien === Number(gia.replace('.', '')) * 10, 'lưu sửa phiếu nhập');

  // thu tiền ngay khi bán, số máy
  await chuyen(page, 'xuatban'); await page.click('#btnAddXuat'); await page.selectOption('#fDoiTac', kh.MaKH); await chonHang(page, 'xuatItemsContainer', 'Camera');
  ok(await page.locator('#xuatItemsContainer .itemBHThang').inputValue() === '12' && await page.locator('#xuatItemsContainer .itemRowBH').isVisible(), 'dòng bán hiện số máy, bảo hành lấy từ danh mục');
  await page.fill('#xuatItemsContainer .itemSerial', 'SN-' + (mt ? 'PC' : 'DT'));
  await page.selectOption('#fThuPT', 'ChuyenKhoan');
  ok(await page.locator('#fThuSo').isVisible() && await page.locator('#nhacThuCK').isVisible(), 'chọn chuyển khoản: hiện ô số tiền và lời nhắc tránh ghi 2 lần');
  await page.fill('#fThuSo', '9000000'); await page.locator('#modalCard .modalActions .btn:not(.secondary)').click(); await cho(900);
  ok(/lớn hơn tổng tiền/.test(await chuModal(page)), 'thu quá tổng tiền thì báo ngay ở ô', await chuModal(page));
  await page.fill('#fThuSo', '300000'); await page.locator('#fThuSo').scrollIntoViewIfNeeded(); await anh('banhang'); ok(await khongTran(), 'biểu mẫu bán hàng không tràn ngang');
  const truoc = (await api('getXuatBanList')).length;
  await page.locator('#modalCard .modalActions .btn:not(.secondary)').dblclick(); await cho(1800);
  let ds = await api('getXuatBanList'); const moiNhat = ds.find(p => Number(p.DaThu) === 300000 && (mt || p.SoCT !== 'XB26-0001'));
  ok(ds.length === truoc + 1 && !!moiNhat, 'lưu 1 phiếu, đã thu 300.000', ds.map(p => [p.SoCT, p.DaThu]));
  // hoàn tác phiếu có thu tiền
  await page.locator('.toast button', { hasText: 'Hoàn tác' }).click(); await cho(1800);
  ok((await api('getXuatBanList')).length === truoc && !(await api('getSoQuyList')).some(q => /^XuatBan:/.test(q.NguonGoc) && q.SoTien === 300000), 'Hoàn tác: xoá cả phiếu bán và khoản thu');
  await api('saveXuatBan', { data: { Ngay: ngay(0), MaKH: kh.MaKH, TenKH: kh.TenKH, items: [{ MaHH: cam.MaHH, SoLuong: 1, DonGia: 900000, ThueSuat: '0', SoSerial: 'SERIAL-' + (mt ? 'PC' : 'DT') }] } });

  // tra bảo hành
  await chuyen(page, 'baohanh'); await page.fill('#timBH', 'serial-' + (mt ? 'pc' : 'dt')); await page.press('#timBH', 'Enter'); await cho(900);
  let chu = await page.locator('#kqBaoHanh').innerText();
  ok(/Khách Một/.test(chu) && /Còn đến/.test(chu) && /12 tháng/.test(chu), 'tra theo số máy ra khách và hạn bảo hành', chu);
  await anh('baohanh'); ok(await khongTran(), 'trang bảo hành không tràn ngang');
  await page.fill('#timBH', 'khong co gi'); await page.click('#formBaoHanh button'); await cho(900);
  ok(/Không thấy/.test(await page.locator('#kqBaoHanh').innerText()), 'không thấy thì báo rõ');

  // gán chuyển khoản chưa khớp
  const soTien = mt ? 1000000 : 1100000;
  await goi0(soTien);
  await chuyen(page, 'soquy'); await anh('soquy');
  await page.locator('#soQuyTableWrap button', { hasText: 'Gán vào phiếu' }).first().click(); await cho(500);
  ok(await page.locator('#tnoSoTien').getAttribute('readonly') !== null && await page.locator('#tnoPT').isDisabled() && /khach gui tien/.test(await chuModal(page)), 'biểu mẫu gán: số tiền, phương thức khoá theo khoản, hiện nội dung ngân hàng', await chuModal(page));
  await page.fill('#tnoDT', 'Khách Một'); await cho(600); await page.press('#tnoDT', 'Enter'); await cho(1200);
  ok((await page.locator('.oThu').count()) >= 1 && (await page.locator('.oThu').first().inputValue()) !== '', 'chọn khách: tự chia vào phiếu nợ');
  await anh('gan'); ok(await khongTran(), 'biểu mẫu gán không tràn ngang');
  const tong = async () => (await api('getSoQuyList')).reduce((s, x) => s + (x.Loai === 'Thu' ? x.SoTien : -x.SoTien), 0), tq = await tong();
  await page.click('#tnoLuu'); await cho(1800);
  ok(await tong() === tq && (await api('getSoQuyList')).some(q => /^XuatBan:/.test(q.NguonGoc) && String(q.MoTa).includes('khach gui tien')), 'gán xong: tổng quỹ không đổi, khoản đã gắn vào phiếu bán');

  // lãi ròng
  await chuyen(page, 'baocao'); await page.click('#btnXemBaoCao'); await cho(1200);
  chu = await page.locator('#baocaoCards').innerText();
  ok(/Lãi ròng/i.test(chu), 'báo cáo có lãi ròng', chu.slice(0, 300));
  await anh('baocao'); ok(await khongTran(), 'báo cáo không tràn ngang');
  ok(loi.length === 0, 'không có lỗi JavaScript', loi);
  await ctx.close();
}
await browser.close();
console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
async function goi0(soTien) { await fetch(API + '/webhook/sepay?secret=bi-mat', { method: 'POST', body: JSON.stringify({ id: soTien, content: 'khach gui tien', transferType: 'in', transferAmount: soTien }) }); }
