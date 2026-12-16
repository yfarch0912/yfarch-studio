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
        if (String(url).includes('/api/voucher')) {
          // Mock validasi server: HEMAT10 = persen 10 (fixture uji UI,
          // bukan kode voucher aktif di server).
          const body = JSON.parse(opts.body || '{}');
          if (String(body.code).toUpperCase() === 'HEMAT10') {
            return Promise.resolve({
              status: 200, ok: true,
              json: () => Promise.resolve({
                valid: true, code: 'HEMAT10', type: 'percent', value: 10,
                min_spend_idr: 0, subtotal: 99000, discount: 9900, total: 89100,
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
  ok('kartu EZTexture tampil harga + coret', !!card
    && card.textContent.includes('Rp99.000') && card.textContent.includes('Rp150.000'));
  ok('mockup video thumbnail + poster + label ilustrasi',
    !!card.querySelector('.card-media video')
    && card.querySelector('.card-media video').getAttribute('poster').includes('eztexture-mockup-v1-poster.webp')
    && card.querySelector('.card-media video').getAttribute('src').includes('eztexture-mockup-v1.mp4')
    && card.textContent.includes('MOCKUP VIDEO'));
  ok('hemat 34% dari 150rb ke 99rb', card.textContent.includes('HEMAT 34%'));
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
  ok('kategori Plugins menampilkan EZTexture',
    doc.querySelectorAll('#grid .card').length === 1);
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
  add.click();
  ok('keranjang berisi 1 item', doc.getElementById('cart-count').textContent === '1');
  ok('subtotal keranjang Rp99.000', doc.getElementById('cart-subtotal').textContent === 'Rp99.000');
  ok('drawer keranjang terbuka', doc.getElementById('drawer').classList.contains('open'));
  ok('keranjang tersimpan localStorage',
    JSON.parse(dom.window.localStorage.getItem('yf-store-cart')).join() === 'yf-eztexture');
  ok('ringkasan checkout total + Machine ID tampil (item lisensi)',
    doc.getElementById('summary').textContent.includes('Rp99.000')
    && doc.getElementById('machine-field').style.display !== 'none');
  ok('tombol checkout menyebut total',
    doc.getElementById('co-submit').textContent.includes('Rp99.000'));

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
    && doc.getElementById('summary').textContent.includes('Rp99.000')
    && !doc.getElementById('summary').textContent.includes('Potongan voucher'));
  voucherInput.value = 'hemat10';
  doc.getElementById('voucher-apply').click();
  await tick();
  ok('voucher terpasang: kode + potongan tampil',
    doc.getElementById('voucher-applied').style.display === 'flex'
    && doc.getElementById('voucher-applied-code').textContent === 'HEMAT10'
    && doc.getElementById('voucher-applied-cut').textContent.includes('Rp9.900'));
  ok('ringkasan: subtotal, potongan, total terpisah',
    doc.getElementById('summary').textContent.includes('Subtotal')
    && doc.getElementById('summary').textContent.includes('Potongan voucher (HEMAT10)')
    && doc.getElementById('summary').textContent.includes('−Rp9.900')
    && doc.getElementById('summary').textContent.includes('Rp89.100'));
  ok('keranjang drawer: potongan + total akhir',
    doc.getElementById('cart-discount').textContent.includes('Rp9.900')
    && doc.getElementById('cart-total').textContent === 'Rp89.100'
    && doc.getElementById('cart-subtotal').textContent === 'Rp99.000');
  ok('tombol bayar menyebut total setelah voucher',
    doc.getElementById('co-submit').textContent.includes('Rp89.100'));
  doc.getElementById('voucher-cancel').click();
  ok('voucher dibatalkan: total kembali Rp99.000',
    doc.getElementById('voucher-applied').style.display === 'none'
    && doc.getElementById('cart-total').textContent === 'Rp99.000'
    && doc.getElementById('co-submit').textContent.includes('Rp99.000')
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
    && doc.getElementById('cart-subtotal').textContent === 'Rp99.000');
  ok('dari plugin: Machine ID terisi otomatis + kolom tampil',
    doc.getElementById('co-machine').value === 'YF-9816-3949'
    && doc.getElementById('machine-field').style.display !== 'none');
  ok('dari plugin: banner + sorot checkout',
    doc.getElementById('from-plugin').style.display === 'block'
    && doc.getElementById('from-plugin').textContent.includes('YF-9816-3949')
    && doc.getElementById('checkout').classList.contains('highlight'));
  dom.window.close();

  console.log(`\nSEMUA LULUS (${passed} pemeriksaan)`);
})().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exit(1);
});
