// Smoke jsdom halaman marketplace Store (plugins.html).
// Jalankan: node tools/test-store-page.js
// Dua keadaan diuji: file plugin belum ada (404 -> segera hadir) dan
// file plugin ada (200 -> keranjang + checkout berfungsi).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('/home/hatch/workspace/ivory-build/node_modules/jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'plugins.html'), 'utf8');
let passed = 0;
function ok(name, cond) {
  assert(cond, name);
  passed += 1;
  console.log('PASS', name);
}
const tick = () => new Promise((r) => setTimeout(r, 30));

function load(headStatus, url) {
  return new JSDOM(html, {
    url: url || 'https://yfarchstudio.web.id/plugins',
    runScripts: 'dangerously',
    beforeParse(window) {
      window.fetch = (url, opts = {}) => {
        if (opts.method === 'HEAD') {
          return Promise.resolve({ status: headStatus, ok: headStatus === 200 });
        }
        if (String(url).includes('/api/checkout')) {
          // Mock harga berlaku server: promo Rp69.000 masih aktif.
          return Promise.resolve({
            status: 200, ok: true,
            json: () => Promise.resolve({
              product: 'yf-eztexture', price_idr: 69000, price_was_idr: 150000,
              promo_active: true, promo_quota: 20,
            }),
          });
        }
        if (String(url).includes('/api/voucher')) {
          // Mock validasi server: HEMAT10 = persen 10 (fixture uji UI,
          // bukan kode voucher aktif di server).
          const body = JSON.parse(opts.body || '{}');
          if (String(body.code).toUpperCase() === 'HEMAT10') {
            return Promise.resolve({
              status: 200, ok: true,
              json: () => Promise.resolve({
                valid: true, code: 'HEMAT10', type: 'percent', value: 10,
                min_spend_idr: 0, subtotal: 69000, discount: 6900, total: 62100,
              }),
            });
          }
          return Promise.resolve({
            status: 400, ok: false,
            json: () => Promise.resolve({
              valid: false, error: 'Kode voucher tidak dikenal atau tidak aktif.',
            }),
          });
        }
        if (String(url).includes('/api/order')) {
          // Mock status order untuk uji pemulihan sesudah muat ulang.
          return Promise.resolve({
            status: 200, ok: true,
            json: () => Promise.resolve({
              order_id: 'YFE-TEST-123', status: 'pending', payable_amount: 1049,
              payment_url: 'https://sakupay.site/pay/test', qr_string: '000201TEST',
              expires_at: null,
            }),
          });
        }
        return Promise.reject(new Error('fetch tak terduga di smoke: ' + url));
      };
      window.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
}

(async () => {
  // --- keadaan segera hadir (file EZTexture belum terpasang) ---
  let dom = load(404);
  let doc = dom.window.document;
  await tick();
  ok('chip kategori 7 (Semua + 6 kategori)', doc.querySelectorAll('#chips .chip').length === 7);
  ok('chip kategori lengkap', [...doc.querySelectorAll('#chips .chip')]
    .map((c) => c.textContent).join('|')
    === 'Semua|Plugins|Landing Page|Aset 3D|Tekstur|Blok CAD (DWG)|Template RAB');
  const card = doc.querySelector('[data-product="yf-eztexture"]');
  ok('kartu EZTexture tampil promo Rp69.000/20 pertama hemat 54%', !!card
    && card.textContent.includes('Rp69.000')
    && card.textContent.includes('PROMO 20 ORANG PERTAMA')
    && card.textContent.includes('188 merek'));
  ok('video demo asli thumbnail + poster + label demo asli',
    !!card.querySelector('.card-media video')
    && card.querySelector('.card-media video').getAttribute('poster').includes('eztexture-demo-poster-winmac-v1.webp')
    && card.querySelector('.card-media video').getAttribute('src').includes('eztexture-demo-asli-v3.mp4')
    && card.textContent.includes('VIDEO DEMO ASLI') && !card.textContent.includes('MOCKUP VIDEO'));
  ok('badge SUPPORT WINDOWS & MAC di thumbnail kartu EZTexture',
    card.textContent.includes('SUPPORT WINDOWS & MAC')
    && !!card.querySelector('.card-media .os-hook'));
  ok('promo: coret Rp150.000 + HEMAT 54% tampil', card.textContent.includes('HEMAT 54%')
    && card.textContent.includes('Rp150.000')
    && !card.textContent.toLowerCase().includes('harga uji'));
  ok('badge kategori + tipe lisensi', card.textContent.includes('Plugins')
    && card.textContent.includes('Lisensi 1 PC'));
  const addBtn = card.querySelector('[data-add]');
  ok('segera hadir: tombol keranjang nonaktif', addBtn.disabled
    && addBtn.textContent.includes('Segera hadir'));
  ok('segera hadir: unduhan nonaktif', !!card.querySelector('.dl-btn.is-disabled'));
  ok('judul halaman Store', doc.title.startsWith('Store —'));

  // kategori kosong -> keadaan kosong jujur
  doc.querySelector('[data-cat="tekstur"]').click();
  ok('kategori Tekstur kosong tampil segera hadir',
    doc.getElementById('empty').style.display === 'block'
    && doc.getElementById('empty').textContent.includes('Produk segera hadir')
    && doc.querySelectorAll('#grid .card').length === 0);
  doc.querySelector('[data-cat="plugins"]').click();
  ok('kategori Plugins menampilkan EZTexture + EZTheme',
    doc.querySelectorAll('#grid .card').length === 2
    && !!doc.querySelector('[data-product="yf-eztheme"]'));
  const themeCard = doc.querySelector('[data-product="yf-eztheme"]');
  ok('kartu EZTheme Rp25.000 coret Rp60.000 hemat 58% 162 tema',
    themeCard.textContent.includes('Rp25.000')
    && themeCard.textContent.includes('Rp60.000')
    && themeCard.textContent.includes('HEMAT 58%')
    && themeCard.textContent.includes('162 tema')
    && themeCard.textContent.includes('SUPPORT WINDOWS & MAC')
    && themeCard.querySelector('img').getAttribute('src').includes('eztheme-poster-v4')
    && themeCard.querySelector('h2 a').getAttribute('href') === '/plugins/yf-eztheme');
  // pencarian
  const search = doc.getElementById('search');
  search.value = 'tidak-ada-produk-ini';
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  ok('pencarian tanpa hasil -> kosong', doc.querySelectorAll('#grid .card').length === 0
    && doc.getElementById('empty').style.display === 'block');
  search.value = 'eztexture';
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  ok('pencarian eztexture ketemu', doc.querySelectorAll('#grid .card').length === 1);
  dom.window.close();

  // --- keadaan aktif (file plugin terpasang) ---
  dom = load(200);
  doc = dom.window.document;
  await tick();
  const add = doc.querySelector('[data-add="yf-eztexture"]');
  ok('aktif: tombol keranjang bisa diklik', !add.disabled);
  const themeLive = doc.querySelector('[data-product="yf-eztheme"]');
  ok('kartu EZTheme: tombol Unduh Windows + macOS satu paket',
    themeLive.textContent.includes('Unduh Windows')
    && themeLive.textContent.includes('Unduh macOS')
    && themeLive.textContent.includes('Satu paket .rbz yang sama untuk Windows & macOS')
    && [...themeLive.querySelectorAll('a.dl-btn')].length === 2
    && [...themeLive.querySelectorAll('a.dl-btn')].every((x) => x.getAttribute('href') === 'downloads/YF-EZTheme.rbz'));
  const texLive = doc.querySelector('[data-product="yf-eztexture"]');
  ok('kartu EZTexture: tombol Unduh Windows + macOS satu paket',
    texLive.textContent.includes('Unduh Windows')
    && texLive.textContent.includes('Unduh macOS')
    && texLive.textContent.includes('Satu paket .rbz yang sama untuk Windows & macOS')
    && [...texLive.querySelectorAll('a.dl-btn')].length === 2
    && [...texLive.querySelectorAll('a.dl-btn')].every((x) => x.getAttribute('href') === 'downloads/YF-EZTexture.rbz'));
  add.click();
  ok('keranjang berisi 1 item', doc.getElementById('cart-count').textContent === '1');
  ok('subtotal keranjang Rp69.000', doc.getElementById('cart-subtotal').textContent === 'Rp69.000');
  ok('pop-up keranjang terbuka di langkah 1', doc.getElementById('checkout').classList.contains('open')
    && doc.querySelector('[data-step="1"]').classList.contains('active')
    && doc.getElementById('modal-title').textContent === 'Keranjang');
  ok('indikator 4 langkah pop-up', doc.querySelectorAll('.step-ind').length === 4
    && [...doc.querySelectorAll('.step-ind')].map((e) => e.textContent.replace(/\s+/g, ' ')).join('|')
      .includes('Keranjang') && doc.body.textContent.includes('Data pembeli')
    && doc.body.textContent.includes('Pembayaran') && doc.body.textContent.includes('Sukses'));
  // Checkout -> langkah data pembeli, kembali -> keranjang, Esc tutup, buka lagi lanjut langkah sama
  doc.getElementById('cart-checkout').click();
  ok('checkout: pop-up langkah 2 data pembeli', doc.querySelector('[data-step="2"]').classList.contains('active')
    && doc.getElementById('modal-title').textContent === 'Data pembeli');
  doc.getElementById('back-to-cart').click();
  ok('kembali ke keranjang langkah 1', doc.querySelector('[data-step="1"]').classList.contains('active'));
  doc.getElementById('cart-checkout').click();
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok('Esc menutup pop-up', !doc.getElementById('checkout').classList.contains('open'));
  doc.getElementById('cart-open').click();
  ok('buka lagi melanjutkan langkah yang sama (2)', doc.getElementById('checkout').classList.contains('open')
    && doc.querySelector('[data-step="2"]').classList.contains('active'));
  doc.getElementById('overlay').click();
  ok('klik luar menutup pop-up', !doc.getElementById('checkout').classList.contains('open'));
  ok('keranjang tersimpan localStorage',
    JSON.parse(dom.window.localStorage.getItem('yf-store-cart')).join() === 'yf-eztexture');
  ok('ringkasan checkout total + Machine ID tampil (item lisensi)',
    doc.getElementById('summary').textContent.includes('Rp69.000')
    && doc.getElementById('machine-field').style.display !== 'none');
  ok('tombol checkout menyebut total',
    doc.getElementById('co-submit').textContent.includes('Rp69.000'));

  // --- voucher: kotak input, kode salah, terapkan, batalkan ---
  const voucherInput = doc.getElementById('voucher-code');
  ok('kotak input voucher + tombol Pakai ada',
    !!voucherInput && !!doc.getElementById('voucher-apply')
    && doc.getElementById('voucher-apply').textContent.includes('Pakai'));
  voucherInput.value = 'SALAH';
  doc.getElementById('voucher-apply').click();
  await tick();
  ok('voucher salah: pesan jelas, total tidak berubah',
    doc.getElementById('voucher-msg').textContent.includes('tidak dikenal')
    && doc.getElementById('summary').textContent.includes('Rp69.000')
    && !doc.getElementById('summary').textContent.includes('Potongan voucher'));
  voucherInput.value = 'hemat10';
  doc.getElementById('voucher-apply').click();
  await tick();
  ok('voucher terpasang: kode + potongan tampil',
    doc.getElementById('voucher-applied').style.display === 'flex'
    && doc.getElementById('voucher-applied-code').textContent === 'HEMAT10'
    && doc.getElementById('voucher-applied-cut').textContent.includes('Rp6.900'));
  ok('ringkasan: subtotal, potongan, total terpisah',
    doc.getElementById('summary').textContent.includes('Subtotal')
    && doc.getElementById('summary').textContent.includes('Potongan voucher (HEMAT10)')
    && doc.getElementById('summary').textContent.includes('−Rp6.900')
    && doc.getElementById('summary').textContent.includes('Rp62.100'));
  ok('keranjang pop-up: potongan + total akhir',
    doc.getElementById('cart-discount').textContent.includes('Rp6.900')
    && doc.getElementById('cart-total').textContent === 'Rp62.100'
    && doc.getElementById('cart-subtotal').textContent === 'Rp69.000');
  ok('tombol bayar menyebut total setelah voucher',
    doc.getElementById('co-submit').textContent.includes('Rp62.100'));
  doc.getElementById('voucher-cancel').click();
  ok('voucher dibatalkan: total kembali Rp69.000',
    doc.getElementById('voucher-applied').style.display === 'none'
    && doc.getElementById('cart-total').textContent === 'Rp69.000'
    && doc.getElementById('co-submit').textContent.includes('Rp69.000')
    && !doc.getElementById('summary').textContent.includes('Potongan voucher'));

  doc.querySelector('[data-remove="yf-eztexture"]').click();
  ok('hapus item: keranjang kosong + subtotal Rp0',
    doc.getElementById('cart-count').textContent === '0'
    && doc.getElementById('cart-subtotal').textContent === 'Rp0');
  ok('keranjang kosong: Machine ID sembunyi',
    doc.getElementById('machine-field').style.display === 'none');
  dom.window.close();

  // --- datang dari plugin: ?machine= terisi otomatis + checkout disorot ---
  dom = load(200, 'https://yfarchstudio.web.id/plugins?machine=YF-9816-3949&product=yf-eztexture#checkout');
  doc = dom.window.document;
  await tick();
  ok('dari plugin: EZTexture otomatis di keranjang',
    doc.getElementById('cart-count').textContent === '1'
    && doc.getElementById('cart-subtotal').textContent === 'Rp69.000');
  ok('dari plugin: Machine ID terisi otomatis + kolom tampil',
    doc.getElementById('co-machine').value === 'YF-9816-3949'
    && doc.getElementById('machine-field').style.display !== 'none');
  ok('dari plugin: banner + pop-up terbuka langkah data pembeli',
    doc.getElementById('from-plugin').style.display === 'block'
    && doc.getElementById('from-plugin').textContent.includes('YF-9816-3949')
    && doc.getElementById('checkout').classList.contains('highlight')
    && doc.getElementById('checkout').classList.contains('open')
    && doc.querySelector('[data-step="2"]').classList.contains('active'));
  dom.window.close();

  // --- kartu bisa diklik ke halaman detail produk ---
  dom = load(200);
  doc = dom.window.document;
  await tick();
  const dcard = doc.querySelector('[data-product="yf-eztexture"]');
  ok('kartu: judul tautan ke detail', !!dcard.querySelector('h2 a')
    && dcard.querySelector('h2 a').getAttribute('href') === '/plugins/yf-eztexture');
  ok('kartu: thumbnail video demo asli tautan ke detail',
    dcard.querySelector('.card-media').tagName === 'A'
    && dcard.querySelector('.card-media').getAttribute('href') === '/plugins/yf-eztexture');
  ok('kartu: tautan Lihat detail produk', [...dcard.querySelectorAll('a')]
    .some((a) => a.getAttribute('href') === '/plugins/yf-eztexture'
      && a.textContent.includes('Lihat detail produk')));
  dom.window.close();

  // --- datang dari halaman detail: ?product= masuk keranjang ---
  dom = load(200, 'https://yfarchstudio.web.id/plugins?product=yf-eztexture#checkout');
  doc = dom.window.document;
  await tick();
  ok('dari detail: EZTexture di keranjang + banner jujur',
    doc.getElementById('cart-count').textContent === '1'
    && doc.getElementById('from-plugin').textContent.includes('sudah masuk keranjang')
    && doc.getElementById('checkout').classList.contains('highlight')
    && doc.getElementById('checkout').classList.contains('open')
    && doc.querySelector('[data-step="2"]').classList.contains('active'));
  dom.window.close();

  // --- pemulihan: kode belum muncul setelah bayar ---
  dom = load(200);
  doc = dom.window.document;
  await tick();
  ok('pemulihan: panel ada, tersembunyi di awal',
    !!doc.getElementById('co-recovery')
    && doc.getElementById('co-recovery').style.display !== 'block'
    && doc.getElementById('co-recovery').textContent.includes('Sudah bayar tapi kode belum muncul?')
    && doc.getElementById('co-recovery').textContent.includes('Jangan bayar lagi'));
  ok('pemulihan: tombol cek lagi + muat ulang + bantuan WA',
    doc.getElementById('co-recheck').textContent.includes('Cek lagi sekarang')
    && doc.getElementById('co-reload').textContent.includes('Muat ulang halaman')
    && doc.getElementById('co-wa-help').getAttribute('href').includes('wa.me/6282142424750'));
  ok('pemulihan: order tersimpan + panel 20 dtk + auto-reload sekali 60 dtk',
    html.includes('yf-store-pending-order')
    && html.includes('setTimeout(showRecovery, 20000)')
    && html.includes('setTimeout(startAutoReloadCountdown, 60000)')
    && html.includes('auto_reloaded')
    && html.includes('Batalkan muat ulang otomatis'));
  dom.window.close();

  // --- pemulihan sesudah muat ulang: ?order= memulihkan QR yang sama ---
  dom = load(200, 'https://yfarchstudio.web.id/plugins?order=YFE-TEST-123#checkout');
  doc = dom.window.document;
  await tick(); await tick();
  ok('resume order: QR + nominal sama tampil, tombol bayar terkunci',
    doc.getElementById('co-qr').style.display === 'block'
    && doc.getElementById('co-amount').textContent === 'Rp1.049'
    && doc.getElementById('co-submit').disabled === true
    && doc.getElementById('co-submit').textContent.includes('Menunggu pembayaran'));
  ok('resume order: pop-up terbuka di langkah pembayaran',
    doc.getElementById('checkout').classList.contains('open')
    && doc.querySelector('[data-step="3"]').classList.contains('active')
    && doc.getElementById('modal-title').textContent === 'Pembayaran QRIS');
  // Tutup pop-up saat menunggu bayar: order tidak hilang, buka lagi langkah sama
  doc.getElementById('cart-close').click();
  ok('tutup saat menunggu: order tetap tersimpan',
    !doc.getElementById('checkout').classList.contains('open')
    && (dom.window.localStorage.getItem('yf-store-pending-order') || '').includes('YFE-TEST-123'));
  doc.getElementById('cart-open').click();
  ok('buka lagi saat menunggu: kembali langkah pembayaran, QR sama',
    doc.querySelector('[data-step="3"]').classList.contains('active')
    && doc.getElementById('co-amount').textContent === 'Rp1.049');
  ok('resume order: tersimpan di localStorage, peringatan anti bayar ganda',
    (dom.window.localStorage.getItem('yf-store-pending-order') || '').includes('YFE-TEST-123')
    && doc.getElementById('co-error').textContent.includes('jangan bayar dua kali'));
  dom.window.close();

  // --- halaman detail produk (plugins/yf-eztexture.html) ---
  const detail = fs.readFileSync(
    path.join(__dirname, '..', 'plugins', 'yf-eztexture.html'), 'utf8');
  const ddom = new JSDOM(detail, { url: 'https://yfarchstudio.web.id/plugins/yf-eztexture' });
  const ddoc = ddom.window.document;
  ok('detail: judul + kata-kata screenshot',
    ddoc.querySelector('h1').textContent.includes('satu-satu di Google')
    && ddoc.body.textContent.includes('76.761')
    && ddoc.body.textContent.includes('Kenapa arsitek')
    && ddoc.body.textContent.includes('Sebelum')
    && ddoc.body.textContent.includes('Tutorial aktivasi plugin'));
  ok('detail: 188 merek (katalog .rbz), bukan 194',
    ddoc.body.textContent.includes('188') && !ddoc.body.textContent.includes('194 merek'));
  ok('detail: lisensi 1 PC, tanpa janji trial/2 PC',
    ddoc.body.textContent.includes('1 PC')
    && !/trial/i.test(ddoc.body.textContent)
    && !ddoc.body.textContent.includes('2 PC'));
  ok('detail: promo Rp69.000 coret Rp150.000 hemat 54% + reguler Rp99.000',
    ddoc.body.textContent.includes('Rp69.000')
    && ddoc.body.textContent.includes('PROMO 20 ORANG PERTAMA')
    && ddoc.body.textContent.includes('HEMAT 54%')
    && ddoc.body.textContent.includes('Rp150.000')
    && ddoc.body.textContent.includes('Rp99.000')
    && !ddoc.body.textContent.includes('HARGA UJI'));
  ok('detail: CTA beli ke checkout Store keranjang terisi',
    [...ddoc.querySelectorAll('a')].some((a) =>
      a.getAttribute('href') === '/plugins?product=yf-eztexture#checkout'
      && a.textContent.includes('Beli sekarang')));
  ok('detail: CTA unduh .rbz',
    [...ddoc.querySelectorAll('a')].some((a) =>
      a.getAttribute('href') === '/downloads/YF-EZTexture.rbz'));
  ok('detail: video demo asli + poster + label demo asli',
    !!ddoc.querySelector('.media video')
    && ddoc.querySelector('.media video').getAttribute('src').includes('eztexture-demo-asli-v3.mp4')
    && ddoc.querySelector('.media video').getAttribute('poster').includes('eztexture-demo-poster-winmac-v1.webp')
    && ddoc.body.textContent.includes('VIDEO DEMO ASLI') && !ddoc.body.textContent.includes('MOCKUP VIDEO'));
  ok('detail: badge SUPPORT WINDOWS & MAC + tombol Windows/macOS',
    ddoc.body.textContent.includes('SUPPORT WINDOWS & MAC')
    && [...ddoc.querySelectorAll('a')].some((a) => a.textContent.includes('Unduh Windows'))
    && [...ddoc.querySelectorAll('a')].some((a) => a.textContent.includes('Unduh macOS')));
  ok('detail: canonical + OG produk',
    ddoc.querySelector('link[rel="canonical"]').getAttribute('href')
      === 'https://yfarchstudio.web.id/plugins/yf-eztexture'
    && ddoc.querySelector('meta[property="og:type"]').getAttribute('content') === 'product');
  ok('detail: FAQ SketchUp 2026 + aktivasi/pembayaran',
    ddoc.body.textContent.includes('SketchUp 2026')
    && ddoc.body.textContent.includes('QRIS')
    && ddoc.body.textContent.includes('Machine ID'));
  ok('detail: tautan balik Store + menu konsisten',
    [...ddoc.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/plugins')
    && [...ddoc.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/360'));
  ok('detail EZTexture: tutorial aktivasi 6 langkah + ilustrasi + jangan bayar dua kali',
    !!ddoc.querySelector('#tutorial-aktivasi')
    && ddoc.querySelectorAll('#tutorial-aktivasi .tut').length === 6
    && ddoc.body.textContent.includes('Ilustrasi langkah')
    && ddoc.body.textContent.includes('Jangan bayar dua kali')
    && [...ddoc.querySelectorAll('a')].some((a) => a.getAttribute('href') === '#tutorial-aktivasi'));
  ok('detail: tautan lupa kode ke halaman pemulihan',
    [...ddoc.querySelectorAll('a')].some((a) =>
      a.getAttribute('href') === '/plugins/pulihkan-kode'));
  ddom.window.close();

  const themeDetail = fs.readFileSync(
    path.join(__dirname, '..', 'plugins', 'yf-eztheme.html'), 'utf8');
  const tdom = new JSDOM(themeDetail, { url: 'https://yfarchstudio.web.id/plugins/yf-eztheme' });
  const tdoc = tdom.window.document;
  ok('detail EZTheme: 162 tema Rp25.000 coret Rp60.000 hemat 58% v1.1.1 Windows & Mac',
    tdoc.body.textContent.includes('162 tema')
    && tdoc.body.textContent.includes('Rp25.000')
    && tdoc.body.textContent.includes('Rp60.000')
    && tdoc.body.textContent.includes('HEMAT 58%')
    && tdoc.body.textContent.includes('v1.1.1')
    && tdoc.body.textContent.includes('SUPPORT WINDOWS & MAC')
    && tdoc.body.textContent.includes('Unduh Windows')
    && tdoc.body.textContent.includes('Unduh macOS')
    && tdoc.body.textContent.includes('chrome native macOS tidak bisa dicat')
    && tdoc.body.textContent.includes('Windows')
    && !tdoc.body.textContent.includes('7.0.5'));
  ok('detail EZTheme: CTA beli + unduh .rbz + canonical',
    [...tdoc.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/plugins?product=yf-eztheme#checkout')
    && [...tdoc.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/downloads/YF-EZTheme.rbz')
    && tdoc.querySelector('link[rel="canonical"]').getAttribute('href') === 'https://yfarchstudio.web.id/plugins/yf-eztheme');

  ok('detail EZTheme: tutorial aktivasi 6 langkah + harga Rp25.000',
    !!tdoc.querySelector('#tutorial-aktivasi')
    && tdoc.querySelectorAll('#tutorial-aktivasi .tut').length === 6
    && tdoc.querySelector('#tutorial-aktivasi').textContent.includes('Rp25.000')
    && tdoc.querySelector('#tutorial-aktivasi').textContent.includes('Extension Manager'));
  ok('store: tautan tutorial aktivasi kedua plugin',
    html.includes('href="/plugins/yf-eztexture#tutorial-aktivasi"')
    && html.includes('href="/plugins/yf-eztheme#tutorial-aktivasi"'));

  // --- tautan pemulihan di Store + halaman pemulihan kode ---
  ok('store: tautan lupa kode ke halaman pemulihan',
    html.includes('href="/plugins/pulihkan-kode"'));
  const recover = fs.readFileSync(
    path.join(__dirname, '..', 'plugins', 'pulihkan-kode.html'), 'utf8');
  let copied = '';
  const rdom = new JSDOM(recover, {
    url: 'https://yfarchstudio.web.id/plugins/pulihkan-kode?machine=YF-ABCD-1234',
    runScripts: 'dangerously',
    beforeParse(window) {
      window.fetch = (url, opts = {}) => {
        assert(String(url).includes('/api/recover-license'), 'fetch pemulihan');
        const body = JSON.parse(opts.body || '{}');
        if (body.email === 'budi@example.com'
          && body.machine_id === 'YF-ABCD-1234'
          && body.order_id === 'YFE-TEST-123456') {
          return Promise.resolve({
            status: 200, ok: true,
            json: () => Promise.resolve({
              ok: true, license_key: 'AAAA-BBBB-CCCC-DDDD',
              machine_id: 'YF-ABCD-1234',
            }),
          });
        }
        return Promise.resolve({
          status: 400, ok: false,
          json: () => Promise.resolve({ error: 'Data tidak cocok dengan pembelian yang sudah lunas.' }),
        });
      };
      Object.defineProperty(window.navigator, 'clipboard', {
        value: { writeText: (t) => { copied = t; return Promise.resolve(); } },
      });
      window.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  const rdoc = rdom.window.document;
  ok('pulihkan: judul + tiga field + canonical',
    rdoc.querySelector('h1').textContent.includes('Lupa kode aktivasi')
    && !!rdoc.getElementById('email') && !!rdoc.getElementById('machine')
    && !!rdoc.getElementById('order')
    && rdoc.querySelector('link[rel="canonical"]').getAttribute('href')
      === 'https://yfarchstudio.web.id/plugins/pulihkan-kode');
  ok('pulihkan: Machine ID dari dialog plugin terisi otomatis',
    rdoc.getElementById('machine').value === 'YF-ABCD-1234');
  rdoc.getElementById('email').value = 'salah@example.com';
  rdoc.getElementById('order').value = 'YFE-TEST-123456';
  rdoc.getElementById('recover-form')
    .dispatchEvent(new rdom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  ok('pulihkan: data salah -> pesan generik, kode tidak tampil',
    rdoc.getElementById('msg').textContent.includes('tidak cocok')
    && !rdoc.getElementById('result').className.includes('show'));
  rdoc.getElementById('email').value = 'budi@example.com';
  rdoc.getElementById('recover-form')
    .dispatchEvent(new rdom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  ok('pulihkan: cocok -> kode tampil + petunjuk tempel di plugin',
    rdoc.getElementById('result').className.includes('show')
    && rdoc.getElementById('license').textContent === 'AAAA-BBBB-CCCC-DDDD'
    && rdoc.getElementById('result-note').textContent.includes('jendela aktivasi plugin'));
  rdoc.getElementById('copy').click();
  await tick();
  ok('pulihkan: tombol salin menyalin kode',
    copied === 'AAAA-BBBB-CCCC-DDDD'
    && rdoc.getElementById('copy').textContent.includes('Tersalin'));
  rdom.window.close();


  // alat cari order owner: tersembunyi, noindex, tidak ditautkan publik
  const admin = fs.readFileSync(
    path.join(__dirname, '..', 'plugins', 'admin-order.html'), 'utf8');
  const sitemap = fs.readFileSync(path.join(__dirname, '..', 'sitemap.xml'), 'utf8');
  ok('admin-order: noindex/nofollow + form login + pencarian',
    admin.includes('name="robots" content="noindex, nofollow"')
    && admin.includes('id="login-form"') && admin.includes('id="search-form"')
    && admin.includes('/api/admin-orders'));
  ok('admin-order: tidak masuk sitemap + tidak ditautkan dari Store/detail/beranda',
    !sitemap.includes('admin-order')
    && !html.includes('admin-order')
    && !fs.readFileSync(path.join(__dirname, '..', 'plugins', 'yf-eztexture.html'), 'utf8').includes('admin-order')
    && !fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').includes('admin-order'));
  ok('admin-order: petunjuk pasang STORE_ADMIN_KEY ada di halaman',
    admin.includes('STORE_ADMIN_KEY') && admin.includes('Environment Variables'));

  ok('store: tombol Batalkan pembayaran di langkah QRIS + konfirmasi + aksi cancel server',
    html.includes('id="co-cancel-payment"')
    && html.includes('Batalkan pembayaran')
    && html.includes("window.confirm('Batalkan pembayaran ini?")
    && html.includes("action: 'cancel'")
    && html.includes('Jangan bayar QR lama itu')
    && html.includes('Keranjang dan data pembeli tetap tersimpan'));

  console.log(`\nSEMUA LULUS (${passed} pemeriksaan)`);
})().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exit(1);
});
