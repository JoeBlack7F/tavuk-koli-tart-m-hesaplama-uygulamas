/* Uygulamayı gerçek Chromium ile telefon ekranında dener. Çalıştırma: node --test "test/*.test.js" */
const { describe, before, after, test: solo } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '../app');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const TARE = { buyuk: 635, orta: 585, kucuk: 500, cokkucuk: 400, kasa: 2000 };
const IDS = Object.keys(TARE);
let server, browser, url;
const errors = [];

before(async () => {
  server = http.createServer((q, r) => {
    let p = new URL(q.url, 'http://x').pathname;
    if (p.endsWith('/')) p += 'index.html';
    fs.readFile(path.join(ROOT, path.normalize(p)), (e, d) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'text/plain' }); r.end(d);
    });
  });
  await new Promise(ok => server.listen(0, ok));
  url = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); assert.deepEqual(errors, []); });

async function phone(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 735 }, isMobile: true, hasTouch: true, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', ...opts });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  return page;
}
const open = async opts => { const p = await phone(opts); await p.goto(url); return p; };
const inc = (p, id, n = 1) => (async () => { for (let i = 0; i < n; i++) await p.tap(`.box:has(#n-${id}) .inc`); })();
const dec = (p, id) => p.tap(`.box:has(#n-${id}) .dec`);
const gross = async (p, t) => { await p.tap('#gross'); await p.waitForTimeout(20); await p.keyboard.type(t); await p.keyboard.press('Enter'); };
const nav = (p, v) => p.tap(`nav [data-v=${v}]`);
const list = p => p.evaluate(() => JSON.parse(localStorage.getItem('tavuk.kayitlar') || '[]'));
const text = (p, s) => p.textContent(s);
const kg = g => `${Math.floor(g / 1000)},${String(g % 1000).padStart(3, '0')}`;

describe('uygulama', { concurrency: 4 }, () => {
const test = solo;
test('açılışta doğrudan hesaplama ekranı gelir, palet 14 kg', async () => {
  const p = await open();
  assert.ok(await p.isVisible('#view-tartim'));
  assert.equal(await p.inputValue('#pallet'), '14,000');
  assert.equal(await text(p, '#panel h2'), 'NET TAVUK AĞIRLIĞI');
  await p.context().close();
});

test('tarifteki örnek ekranda 102,190 gösterir ve kendiliğinden kaydedilir', async () => {
  const p = await open();
  await inc(p, 'buyuk', 6);
  await gross(p, '120');
  assert.equal(await text(p, '#net'), '102,190');
  assert.equal(await text(p, '#sCount'), '6');
  assert.equal(await text(p, '#sBox'), '3,810 kg');
  assert.equal(await text(p, '#sPallet'), '14,000 kg');
  assert.equal(await text(p, '#sTare'), '17,810 kg');
  assert.equal(await text(p, '#sGross'), '120,000 kg');
  const [r, ...rest] = await list(p);
  assert.equal(rest.length, 0);
  assert.deepEqual([r.gross, r.pallet, r.boxTare, r.net, r.counts.buyuk], [120000, 14000, 3810, 102190, 6]);
  assert.ok(Math.abs(Date.now() - r.t) < 60000);
  await p.context().close();
});

test('200 rastgele koli kombinasyonu ekranda doğru sonuç verir', async () => {
  const p = await open();
  let seed = 42;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 200; i++) {
    const n = IDS.map(() => (rnd(3) ? rnd(60) : 0));
    if (!n.some(Boolean)) n[rnd(5)] = 1;
    const off = i % 5 === 0;
    const pallet = off ? 0 : i % 4 ? 14000 : 1 + rnd(40000);
    const boxTare = n.reduce((s, x, k) => s + x * TARE[IDS[k]], 0);
    const g = boxTare + pallet + 1 + rnd(1500000);
    for (let k = 0; k < 5; k++) await p.fill(`#n-${IDS[k]}`, String(n[k]));
    await p.evaluate(on => document.querySelector(`#palletMode [data-on="${on}"]`).click(), off ? 0 : 1);
    if (!off) await p.fill('#pallet', kg(pallet));
    await p.fill('#gross', i % 2 ? kg(g) : kg(g).replace(',', '.'));
    assert.equal(await text(p, '#net'), kg(g - pallet - boxTare));
    assert.equal(await text(p, '#sBox'), kg(boxTare) + ' kg');
    assert.equal(await text(p, '#sTare'), kg(boxTare + pallet) + ' kg');
    assert.equal(await text(p, '#sCount'), String(n.reduce((a, b) => a + b)));
    await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#ask').open && document.querySelector('#askNew').click(); document.querySelector('#primary').click(); });
  }
  const recs = await list(p);
  assert.equal(recs.length, 200);
  for (const r of recs) assert.equal(r.net, r.gross - r.pallet - IDS.reduce((s, k) => s + r.counts[k] * TARE[k], 0));
  await p.context().close();
});

test('koli adedi eksiye düşmez, elle girişte sadece rakam kabul edilir', async () => {
  const p = await open();
  assert.ok(await p.isDisabled('.box:has(#n-buyuk) .dec'));
  await inc(p, 'buyuk', 2); await dec(p, 'buyuk'); await dec(p, 'buyuk');
  assert.equal(await p.inputValue('#n-buyuk'), '0');
  assert.ok(await p.isDisabled('.box:has(#n-buyuk) .dec'));
  await p.tap('#n-orta'); await p.waitForTimeout(20); await p.keyboard.type('-1a2'); await p.keyboard.press('Enter');
  assert.equal(await p.inputValue('#n-orta'), '12');
  await p.context().close();
});

test('virgül ve nokta aynı sonucu verir, çıkınca üç ondalığa tamamlanır', async () => {
  const p = await open();
  for (const [t, want] of [['120.5', '120,500'], ['120,5', '120,500'], ['99.055', '99,055'], ['7', '7,000'], [',5', '0,500']]) {
    await p.fill('#gross', ''); await gross(p, t);
    assert.equal(await p.inputValue('#gross'), want);
  }
  await p.context().close();
});

test('eksik ve hatalı girişte uyarır, kaydetmez', async () => {
  const p = await open();
  assert.match(await text(p, '#msg'), /Adetleri ve kantar/);
  await gross(p, '12');
  assert.match(await text(p, '#msg'), /fazla olmalı/);
  assert.equal(await p.getAttribute('#panel', 'data-state'), 'err');
  assert.equal(await text(p, '#net'), '—');
  await p.fill('#gross', '100'); await p.press('#gross', 'Enter');
  assert.match(await text(p, '#msg'), /Koli veya kasa girilmedi/);
  await inc(p, 'orta');
  await p.fill('#pallet', '');
  assert.match(await text(p, '#msg'), /Palet ağırlığını girin/);
  assert.notEqual(await p.getAttribute('#panel', 'data-state'), 'ok');
  await p.context().close();
});

test('Yeni tartım ekranı temizler, geri al geri getirir', async () => {
  const p = await open();
  await inc(p, 'kucuk', 3); await gross(p, '80');
  await p.tap('#primary');
  assert.equal(await p.inputValue('#gross'), '');
  assert.equal(await p.inputValue('#n-kucuk'), '0');
  assert.match(await text(p, '#toastText'), /Kaydedildi: net 64,500 kg/);
  await p.tap('#toastBtn');
  assert.equal(await p.inputValue('#gross'), '80,000');
  assert.equal((await list(p)).length, 1);
  await p.context().close();
});

test('kayıtlı tartımda kantar değişince sorar: yeni palet önceki kaydı korur', async () => {
  const p = await phone();
  await p.clock.install();
  await p.goto(url);
  await inc(p, 'buyuk', 6); await gross(p, '120');
  await p.clock.runFor(15000);
  await inc(p, 'buyuk', 2);                 // sıradaki paletin kolileri, "Yeni tartım"a basılmadan
  await p.clock.runFor(2000);
  await gross(p, '135,5');
  await p.clock.runFor(100);
  assert.ok(await p.isVisible('#ask'));
  await p.tap('#askNew');
  const r = (await list(p)).sort((a, b) => a.gross - b.gross);
  assert.deepEqual(r.map(x => [x.counts.buyuk, x.gross, x.net]), [[6, 120000, 102190], [8, 135500, 116420]]);
  await p.context().close();
});

test('kayıtlı tartımda kantar değişince sorar: düzeltme aynı kaydı değiştirir', async () => {
  const p = await open();
  await inc(p, 'buyuk', 6); await gross(p, '102'); await gross(p, '120');
  await p.tap('#askFix');
  assert.deepEqual((await list(p)).map(x => x.gross), [120000]);
  await gross(p, '121');
  await p.waitForSelector('#ask[open]');
  await p.keyboard.press('Escape');          // vazgeçince eski değer durur
  assert.equal(await p.inputValue('#gross'), '120,000');
  assert.deepEqual((await list(p)).map(x => x.gross), [120000]);
  await p.context().close();
});

test('kantar değişip doğrudan Yeni tartım ya da + basılsa da hiçbir tartım kaybolmaz', async () => {
  const p = await open();
  const type = async t => { await p.tap('#gross'); await p.waitForTimeout(20); await p.keyboard.type(t); };
  await inc(p, 'buyuk', 6); await gross(p, '120');
  await type('135'); await p.tap('#primary');
  await p.waitForSelector('#ask[open]');
  assert.equal(await p.inputValue('#gross'), '135,000');
  await p.tap('#askNew'); await p.tap('#primary');
  assert.deepEqual((await list(p)).map(x => x.gross), [120000, 135000]);
  await inc(p, 'orta', 1); await gross(p, '80');
  await type('90'); await inc(p, 'orta', 1);
  await p.waitForSelector('#ask[open]'); await p.tap('#askFix');
  assert.deepEqual((await list(p)).map(x => [x.gross, x.counts.orta]), [[120000, 0], [135000, 0], [90000, 2]]);
  await p.context().close();
});

test('palet ayarı kalıcıdır, yeni tartımda kullanılır, eski kaydı değiştirmez', async () => {
  const p = await open();
  await inc(p, 'buyuk', 6); await gross(p, '120');
  await nav(p, 'ayarlar');
  await p.fill('#setPallet', '16.5'); await p.press('#setPallet', 'Enter');
  await nav(p, 'tartim');
  assert.equal(await text(p, '#net'), '102,190');
  await p.tap('#primary');
  assert.equal(await p.inputValue('#pallet'), '16,500');
  await p.reload();
  assert.equal(await p.inputValue('#pallet'), '16,500');
  await inc(p, 'buyuk', 6); await gross(p, '120');
  assert.equal(await text(p, '#net'), '99,690');
  await p.fill('#pallet', '20'); await p.press('#pallet', 'Enter');   // ana ekrandan değişince de hatırlanır
  await p.tap('#primary');
  assert.equal(await p.inputValue('#pallet'), '20,000');
  await nav(p, 'ayarlar'); await p.tap('#resetPallet');
  assert.equal(await p.inputValue('#setPallet'), '14,000');
  assert.deepEqual((await list(p)).map(r => r.pallet), [14000, 20000]);
  await p.context().close();
});

const mode = (p, on) => p.tap(`#palletMode [data-on="${on}"]`);
const pressed = (p, box) => p.getAttribute(`${box} [data-on="1"]`, 'aria-pressed');

test('paletli / paletsiz: hesap doğru, 14 kg kaybolmaz, seçim hatırlanır', async () => {
  const p = await open();
  assert.equal(await pressed(p, '#palletMode'), 'true');
  await inc(p, 'buyuk', 6); await gross(p, '120');
  assert.equal(await text(p, '#net'), '102,190');
  await mode(p, 0);
  assert.equal(await text(p, '#net'), '116,190');
  assert.equal(await text(p, '#sPallet'), 'Paletsiz');
  assert.equal(await text(p, '#sTare'), '3,810 kg');
  assert.ok(!(await p.isVisible('#pallet')));
  await p.reload();
  assert.equal(await pressed(p, '#palletMode'), 'false');
  assert.equal(await text(p, '#net'), '116,190');
  await p.tap('#primary');
  assert.equal(await pressed(p, '#palletMode'), 'false');
  await mode(p, 1);
  assert.equal(await p.inputValue('#pallet'), '14,000');
  await p.reload();
  assert.equal(await p.inputValue('#pallet'), '14,000');
  assert.deepEqual((await list(p)).map(r => [r.pallet, r.net]), [[0, 116190]]);
  await p.context().close();
});

test('palet alanı silinince ya da 0 yazılınca 14 kg geri gelir', async () => {
  const p = await open();
  await p.fill('#pallet', ''); await p.press('#pallet', 'Enter');
  assert.equal(await p.inputValue('#pallet'), '14,000');
  await p.fill('#pallet', '0'); await p.press('#pallet', 'Enter');
  assert.equal(await pressed(p, '#palletMode'), 'false');     // 0 yazmak paletsiz demektir
  await p.reload();
  await mode(p, 1);
  assert.equal(await p.inputValue('#pallet'), '14,000');
  await nav(p, 'ayarlar');
  await p.fill('#setPallet', '0'); await p.press('#setPallet', 'Enter');
  assert.equal(await p.inputValue('#setPallet'), '14,000');
  assert.match(await text(p, '#setPalletHint'), /Paletsiz/);
  await p.context().close();
});

test('eski sürümde 0 kalmış telefon güncellenince 14 kg ile açılır, kayıtlar durur', async () => {
  const p = await open();
  await p.goto('about:blank');
  await p.addInitScript(() => {
    if (sessionStorage.x) return;
    sessionStorage.x = 1;
    const counts = { buyuk: 6, orta: 0, kucuk: 0, cokkucuk: 0 }, none = { buyuk: 0, orta: 0, kucuk: 0, cokkucuk: 0 };
    localStorage.setItem('tavuk.ayarlar', '{"pallet":0,"theme":"dark"}');
    localStorage.setItem('tavuk.kayitlar', JSON.stringify([{ id: 'a', t: 1798147994779, counts, gross: 120000, pallet: 0, boxTare: 3810, net: 116190 }]));
    localStorage.setItem('tavuk.taslak', JSON.stringify({ main: { id: null, counts: none, gross: '', pallet: '0,000', grossDone: false, last: 0, before: null },
      quick: { id: null, counts: none, gross: '', active: 'buyuk', fresh: true, done: false, pallet: 0 } }));
  });
  await p.goto(url);
  assert.equal(await pressed(p, '#palletMode'), 'true');
  assert.equal(await p.inputValue('#pallet'), '14,000');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await nav(p, 'gecmis');
  assert.match(await text(p, '.rec .what'), /6 büyük, paletsiz/);
  await p.tap('.rec > button'); await p.tap('.rec .edit');      // kasa ve isim alanı olmayan eski kayıt
  assert.equal(await p.inputValue('#n-kasa'), '0');
  assert.equal(await p.inputValue('#name'), '');
  assert.equal(await text(p, '#msg'), 'Kayıttaki değerler');
  await p.context().close();
});

test('geçmişten düzenlerken palet seçimi yalnızca o kaydı değiştirir', async () => {
  const p = await open();
  await inc(p, 'buyuk', 6); await gross(p, '120'); await p.tap('#primary');
  await nav(p, 'gecmis'); await p.tap('.rec > button'); await p.tap('.rec .edit');
  await mode(p, 0); await p.tap('#primary');
  assert.match(await text(p, '.rec .more'), /Palet darasıPaletsiz/);
  assert.deepEqual((await list(p)).map(r => [r.pallet, r.net]), [[0, 116190]]);
  await p.tap('.rec .edit'); await mode(p, 1);
  assert.equal(await p.inputValue('#pallet'), '14,000');
  await p.tap('#editCancel'); await nav(p, 'tartim');
  assert.equal(await pressed(p, '#palletMode'), 'true');
  await p.context().close();
});

test('hızlı modda paletli / paletsiz', async () => {
  const p = await open();
  const keys = async s => { for (const k of s) await p.tap(`[data-key="${k}"]`); };
  await nav(p, 'hizli');
  assert.equal(await pressed(p, '#qPalletMode'), 'true');
  await keys('6'); await p.tap('#qGross'); await keys('120');
  await p.tap('#qPalletMode [data-on="0"]'); await p.tap('#qCalc');
  assert.equal(await text(p, '#qNet'), '116,190');
  await p.tap('#qFix'); await p.tap('#qPalletMode [data-on="1"]'); await p.tap('#qCalc');
  assert.equal(await text(p, '#qNet'), '102,190');
  assert.deepEqual((await list(p)).map(r => r.pallet), [14000]);
  await p.context().close();
});

test('kasa çok küçük kolinin altındadır, 2 kg düşer', async () => {
  const p = await open();
  assert.match(await text(p, '#boxes .box:last-child .name'), /KASA\s*2 KG/);
  await inc(p, 'kasa', 3); await gross(p, '120');
  assert.equal(await text(p, '#net'), '100,000');
  assert.equal(await text(p, '#sBox'), '6,000 kg');
  await nav(p, 'gecmis');
  assert.match(await text(p, '.rec .what'), /3 kasa/);
  await p.tap('.rec > button');
  assert.match(await text(p, '.rec .more'), /Kasa, 2 kg3 adet/);
  await p.context().close();
});

test('isim: tartarken yazılır, geçmişte görünür, düzenlenir, sonraki tartıma taşınmaz', async () => {
  const p = await open();
  const name = async (s, t) => { await p.fill(s, t); await p.press(s, 'Enter'); };
  await inc(p, 'buyuk', 6); await gross(p, '120');
  await name('#name', '  Ahmet <b>Usta</b> göğüs ');
  assert.equal((await list(p))[0].name, 'Ahmet <b>Usta</b> göğüs');
  await p.reload();
  assert.equal(await p.inputValue('#name'), 'Ahmet <b>Usta</b> göğüs');
  await p.tap('#primary');
  assert.equal(await p.inputValue('#name'), '');
  await inc(p, 'orta'); await gross(p, '50'); await p.tap('#primary');
  await nav(p, 'gecmis');
  assert.equal(await text(p, '.rec .who'), 'Ahmet <b>Usta</b> göğüs');
  assert.equal(await p.locator('.rec .who').count(), 1);
  await p.tap('.rec:not(:has(.who)) > button'); await p.tap('.rec .edit');
  await name('#name', 'Mehmet');
  assert.equal(await text(p, '#msg'), 'Değişiklik henüz kaydedilmedi');
  await p.tap('#primary');
  assert.match(await text(p, '.rec .more'), /İsimMehmet/);
  assert.deepEqual((await list(p)).map(r => [r.name, r.net]), [['Ahmet <b>Usta</b> göğüs', 102190], ['Mehmet', 35415]]);
  await p.tap('.rec .edit'); await p.tap('#name');           // eski isimler önerilir
  assert.deepEqual(await p.$$eval('#nameHints button', o => o.map(x => x.textContent)), ['Ahmet <b>Usta</b> göğüs']);
  await p.context().close();
});

/* Ekran klavyesi: açılınca görünen alan k kadar kısalır. Alanlara yalnızca gerçekten göründükleri yerden dokunulur. */
const keyboard = (p, w, h, k) => ({ up: () => p.setViewportSize({ width: w, height: h - k }), down: () => p.setViewportSize({ width: w, height: h }) });
const finger = async (p, s) => {
  const at = await p.evaluate(s => {
    const e = document.querySelector(s), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return document.elementFromPoint(x, y) === e ? [x, y] : null;
  }, s);
  assert.ok(at, s + ' ekranda görünmüyor');
  await p.touchscreen.tap(...at);
};
for (const [w, h, k] of [[360, 600, 270], [360, 660, 290], [360, 735, 290], [412, 850, 310]])
  test(`ekran klavyesiyle kantardan isme geçilir (${w}x${h})`, async () => {
    const flows = {
      'doğrudan dokununca': async (p, kb) => { await finger(p, '#name'); },
      'klavye bir an kapanıp açılınca': async (p, kb) => { await finger(p, '#name'); await kb.down(); await p.waitForTimeout(60); await kb.up(); },
      'tamam tuşundan hemen sonra': async (p, kb) => { await p.keyboard.press('Enter'); await p.waitForTimeout(30); await p.tap('#name'); await kb.down(); await p.waitForTimeout(200); await kb.up(); },
      'klavye kapandıktan sonra': async (p, kb) => { await p.keyboard.press('Enter'); await kb.down(); await p.waitForTimeout(300); await finger(p, '#name'); await kb.up(); },
      'geri tuşuyla kapatınca': async (p, kb) => { await kb.down(); await p.waitForTimeout(1100); assert.equal(await p.inputValue('#gross'), '120,000'); await finger(p, '#name'); await kb.up(); },
    };
    await Promise.all(Object.entries(flows).map(async ([name, run]) => {
      const p = await open({ viewport: { width: w, height: h } }), kb = keyboard(p, w, h, k);
      await inc(p, 'buyuk', 6);
      await finger(p, '#gross'); await kb.up(); await p.waitForTimeout(120); await p.keyboard.type('120');
      await run(p, kb);
      await p.waitForTimeout(700);
      await p.keyboard.type('Ahmet');
      assert.equal(await p.inputValue('#name'), 'Ahmet', name);
      await p.keyboard.press('Enter'); await kb.down();
      assert.deepEqual((await list(p)).map(r => [r.name, r.net]), [['Ahmet', 102190]], name);
      await p.context().close();
    }));
  });

test('önceki isme tek dokunuşla yazılır, hızlı modda da', async () => {
  const p = await open(), kb = keyboard(p, 360, 735, 290);
  await inc(p, 'orta'); await gross(p, '50'); await p.fill('#name', 'İbrahim Usta'); await p.press('#name', 'Enter'); await p.tap('#primary');
  await inc(p, 'orta'); await gross(p, '60');
  await p.tap('#name'); await kb.up(); await p.waitForTimeout(100);
  await p.keyboard.type('ibr'); await finger(p, '#nameHints button'); await kb.down();
  assert.equal(await p.inputValue('#name'), 'İbrahim Usta');
  assert.ok(!(await p.isVisible('#nameHints')));
  await nav(p, 'hizli');
  await p.tap('[data-key="1"]'); await p.tap('#qGross'); await p.tap('[data-key="9"]'); await p.tap('[data-key="0"]'); await p.tap('#qCalc');
  await finger(p, '#qName'); await kb.up(); await p.waitForTimeout(100); await finger(p, '#qNameHints button'); await kb.down();
  assert.deepEqual((await list(p)).map(r => r.name), ['İbrahim Usta', 'İbrahim Usta', 'İbrahim Usta']);
  await p.context().close();
});

test('hızlı modda sonuç ekranında isim verilir', async () => {
  const p = await open();
  await nav(p, 'hizli');
  await p.tap('#types > button:nth-child(5)'); await p.tap('[data-key="2"]');
  await p.tap('#qGross'); for (const k of '118') await p.tap(`[data-key="${k}"]`);
  await p.tap('#qCalc');
  assert.equal(await text(p, '#qNet'), '100,000');
  await p.fill('#qName', 'Kanat'); await p.press('#qName', 'Enter');
  assert.deepEqual((await list(p)).map(r => [r.name, r.net]), [['Kanat', 100000]]);
  await p.tap('#qFix'); await p.tap('#qCalc');
  assert.equal(await p.inputValue('#qName'), 'Kanat');
  await p.tap('#qNew'); await p.tap('[data-key="1"]'); await p.tap('#qGross'); await p.tap('[data-key="5"]'); await p.tap('[data-key="0"]'); await p.tap('#qCalc');
  assert.equal(await p.inputValue('#qName'), '');
  assert.deepEqual((await list(p)).map(r => r.name), ['Kanat', '']);
  await p.context().close();
});

test('360x735 telefonda bütün girişler kaydırmadan görünür', async () => {
  const p = await open();
  const end = await p.evaluate(() => [document.querySelector('#nameEntry').getBoundingClientRect().bottom, document.querySelector('#panel').getBoundingClientRect().top]);
  assert.ok(end[0] <= end[1], end.join(' > '));
  await p.context().close();
});

test('hızlı mod: birden fazla koli türü, hata, düzeltme, kayıt', async () => {
  const p = await open();
  const keys = async s => { for (const k of s) await p.tap(`[data-key="${k}"]`); };
  await nav(p, 'hizli');
  await p.tap('#qCalc');
  assert.match(await text(p, '#qMsg'), /Adetleri/);
  await p.tap('#types button:nth-child(1)'); await keys('10');
  await p.tap('#types button:nth-child(2)'); await keys('5');
  await p.tap('#types button:nth-child(3)'); await keys('3');
  await p.tap('#types button:nth-child(4)'); await keys('2');
  await p.tap('#qCalc');
  assert.match(await text(p, '#qMsg'), /Kantar ağırlığını girin/);
  await keys('350,75');
  assert.equal((await list(p)).length, 0);
  await p.tap('#qCalc');
  assert.equal(await text(p, '#qNet'), '325,175');
  await p.tap('#qFix'); await keys('351'); await p.tap('#qCalc');
  assert.equal(await text(p, '#qNet'), '325,425');
  assert.deepEqual((await list(p)).map(r => r.net), [325425]);
  await p.tap('#qNew');
  assert.ok(await p.isVisible('#pad'));
  await p.context().close();
});

test('geçmiş: inceleme, düzenleme, silme, geri alma; kapatıp açınca durur', async () => {
  const p = await open();
  await inc(p, 'buyuk', 6); await inc(p, 'cokkucuk', 2); await gross(p, '120'); await p.tap('#primary');
  await inc(p, 'orta', 4); await gross(p, '90'); await p.tap('#primary');
  await p.close({ runBeforeUnload: false });
  const q = await p.context().newPage();
  q.on('pageerror', e => errors.push(e.message));
  await q.goto(url);
  assert.equal(await q.inputValue('#gross'), '');
  await nav(q, 'gecmis');
  assert.equal(await q.locator('.rec').count(), 2);
  await q.tap('.rec:has-text("6 büyük, 2 çok küçük") > button');
  const detail = await text(q, '.rec .more');
  for (const s of ['120,000 kg', '6 adet', '2 adet', '4,610 kg', '14,000 kg', '18,610 kg', 'Tarih ve saat']) assert.ok(detail.includes(s), s);
  const t0 = (await list(q))[0].t;
  await q.tap('.rec .edit');
  assert.ok(await q.isVisible('#editBar'));
  await inc(q, 'buyuk'); await gross(q, '130');
  assert.equal((await list(q))[0].gross, 120000);           // KAYDET'e basmadan değişmez
  assert.ok(!(await q.isVisible('#ask')));
  await q.tap('#primary');
  let r = (await list(q))[0];
  assert.deepEqual([r.counts.buyuk, r.gross, r.net, r.t], [7, 130000, 130000 - 14000 - 7 * 635 - 800, t0]);
  await q.tap('.rec .edit'); await inc(q, 'buyuk', 3); await q.tap('#editCancel');
  assert.equal((await list(q))[0].counts.buyuk, 7);
  await q.tap('.rec .del');
  assert.equal((await list(q)).length, 1);
  await q.tap('#toastBtn');
  assert.equal((await list(q)).length, 2);
  await q.context().close();
});

test('yarım kalan giriş uygulama kapanınca kaybolmaz', async () => {
  const p = await open();
  await inc(p, 'kucuk', 5);
  await p.reload();
  assert.equal(await p.inputValue('#n-kucuk'), '5');
  await p.context().close();
});

test('telefonun geri tuşu hesaplama ekranına döner', async () => {
  const p = await open();
  await nav(p, 'gecmis'); await nav(p, 'ayarlar');
  await p.goBack();
  assert.ok(await p.isVisible('#view-tartim'));
  await p.context().close();
});

test('bozuk veya eksik depoda çökmeden açılır', async () => {
  const p = await open();
  await p.evaluate(() => { onpagehide = null; localStorage.setItem('tavuk.kayitlar', '{bozuk'); localStorage.setItem('tavuk.ayarlar', '[]'); localStorage.setItem('tavuk.taslak', 'x'); });
  await p.goto('about:blank'); await p.goto(url);
  await inc(p, 'buyuk'); await gross(p, '50');
  assert.equal(await text(p, '#net'), '35,365');
  assert.equal(await p.evaluate(() => localStorage.getItem('tavuk.kayitlar.bozuk')), '{bozuk');
  await p.context().close();
});

test('en uzun sayılarda ve dar ekranda taşma yok, butonlar en az 44 px', async () => {
  const all = [];
  for (const [width, height] of [[320, 568], [360, 640], [360, 735], [412, 850], [740, 360], [820, 1180]]) {
    const p = await open({ viewport: { width, height } });
    for (const id of IDS) await p.fill(`#n-${id}`, '888');
    await p.fill('#gross', '99999,999'); await p.press('#gross', 'Enter');
    await p.fill('#name', 'Çokuzunbirisimdirbubirsatırasığmayacakxx'); await p.press('#name', 'Enter');
    for (const v of ['tartim', 'hizli', 'gecmis', 'ayarlar']) {
      await nav(p, v);
      if (v === 'gecmis') await p.tap('.rec > button');
      const bad = await p.evaluate(() => {
        const out = [];
        for (const e of document.querySelectorAll('body *')) {
          const r = e.getBoundingClientRect();
          if (!r.width || e.closest('svg') || e.closest('.toast')) continue;
          if (r.right > innerWidth + 1 || r.left < -1) out.push('taşma ' + e.tagName + '.' + e.className + '#' + e.id);
          if (e.tagName === 'INPUT' && !/name/i.test(e.id) && e.scrollWidth > e.clientWidth + 1) out.push('kesik ' + e.id);
          if (['BUTTON', 'INPUT'].includes(e.tagName) && r.height < 44) out.push('küçük ' + e.className + e.id + r.height);
          if (e.tagName !== 'INPUT' && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) out.push('içerik ' + e.tagName + '.' + e.className + '#' + e.id);
        }
        return out;
      });
      all.push(...bad.map(x => `${width}x${height} ${v}: ${x}`));
    }
    await p.context().close();
  }
  assert.deepEqual(all, []);
});

test('koyu tema seçilir ve hatırlanır', async () => {
  const p = await open();
  await nav(p, 'ayarlar'); await p.tap('#theme [data-t=dark]');
  await p.reload();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await p.context().close();
});

});

solo('PWA: yüklenebilir, internet kesikken açılır, hesaplar ve kaydeder', async () => {
  const p = await open();
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  const cdp = await p.context().newCDPSession(p);
  const man = await cdp.send('Page.getAppManifest');
  assert.deepEqual(man.errors, []);
  const inst = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(inst.installabilityErrors.filter(e => e.errorId !== 'in-incognito'), []);
  await p.context().setOffline(true);
  await new Promise(ok => { server.closeAllConnections(); server.close(ok); });   // sunucu da kapalı
  await p.goto('about:blank');
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  assert.ok(await p.evaluate(() => document.fonts.check('700 20px Barlow', 'ğ')));
  await inc(p, 'buyuk', 6); await gross(p, '120');
  assert.equal(await text(p, '#net'), '102,190');
  await p.reload();
  await nav(p, 'gecmis');
  assert.equal(await p.locator('.rec').count(), 1);
  await p.context().close();
});
