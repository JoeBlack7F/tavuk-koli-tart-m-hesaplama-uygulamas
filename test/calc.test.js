const test = require('node:test');
const assert = require('node:assert/strict');
const { BOXES, parseKg, cleanKg, formatKg, compute } = require('../app/calc.js');

const c = (buyuk = 0, orta = 0, kucuk = 0, cokkucuk = 0, kasa = 0) => ({ buyuk, orta, kucuk, cokkucuk, kasa });

test('koli daraları tarifle aynı', () => {
  assert.deepEqual(BOXES.map(b => b.tare), [635, 585, 500, 400, 2000]);
});

test('tarifteki örnek: 6 büyük, 14 kg palet, 120 kg kantar = 102,190 kg', () => {
  const r = compute({ counts: c(6), gross: 120000, pallet: 14000 });
  assert.equal(r.boxTare, 3810);
  assert.equal(r.tare, 17810);
  assert.equal(r.net, 102190);
  assert.equal(r.boxCount, 6);
  assert.equal(r.ok, true);
  assert.equal(formatKg(r.boxTare), '3,810');
  assert.equal(formatKg(r.net), '102,190');
});

test('elle hesaplanmış karışık koliler', () => {
  // [büyük, orta, küçük, çok küçük, palet, brüt, koli darası, net]
  const rows = [
    [1, 0, 0, 0, 14000, 50000, 635, 35365],
    [0, 1, 0, 0, 14000, 50000, 585, 35415],
    [0, 0, 1, 0, 14000, 50000, 500, 35500],
    [0, 0, 0, 1, 14000, 50000, 400, 35600],
    [1, 1, 1, 1, 14000, 50000, 2120, 33880],
    [10, 5, 3, 2, 14000, 350750, 11575, 325175],
    [24, 12, 0, 6, 15500, 812345, 24660, 772185],
    [0, 7, 9, 0, 0, 99999, 8595, 91404],
    [40, 40, 40, 40, 14000, 1250500, 84800, 1151700],
  ];
  for (const [a, b, d, e, pallet, gross, boxTare, net] of rows) {
    const r = compute({ counts: c(a, b, d, e), gross, pallet });
    assert.equal(r.boxTare, boxTare);
    assert.equal(r.net, net);
  }
});

test('kasa 2 kg düşer, kolilerle birlikte de doğru', () => {
  assert.equal(compute({ counts: c(0, 0, 0, 0, 1), gross: 50000, pallet: 14000 }).net, 34000);
  const r = compute({ counts: c(6, 0, 0, 2, 3), gross: 120000, pallet: 14000 });
  assert.deepEqual([r.boxCount, r.boxTare, r.tare, r.net], [11, 10610, 24610, 95390]);
  // Kasa alanı olmayan eski kayıtlar aynı sonucu verir
  assert.equal(compute({ counts: { buyuk: 6 }, gross: 120000, pallet: 14000 }).net, 102190);
});

test('0-8 arası bütün koli ve kasa kombinasyonları (59.049) gramına kadar doğru', () => {
  let n = 0;
  for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) for (let k = 0; k <= 8; k++)
    for (let d = 0; d <= 8; d++) for (let e = 0; e <= 8; e++) {
      // Bağımsız yol: koli koli toplayarak
      let tare = 0n;
      for (let i = 0; i < a; i++) tare += 635n;
      for (let i = 0; i < b; i++) tare += 585n;
      for (let i = 0; i < d; i++) tare += 500n;
      for (let i = 0; i < e; i++) tare += 400n;
      for (let i = 0; i < k; i++) tare += 2000n;
      const gross = 200000 + ((a * 7919 + b * 104729 + d * 1299709 + e * 15485863) % 900001);
      const pallet = (a + b * 3 + d * 5 + e * 7) * 250;
      const r = compute({ counts: c(a, b, d, e, k), gross, pallet });
      assert.equal(BigInt(r.boxTare), tare);
      assert.equal(BigInt(r.net), BigInt(gross) - BigInt(pallet) - tare);
      assert.ok(Number.isSafeInteger(r.net));
      n++;
    }
  assert.equal(n, 59049);
});

test('ağırlık okuma: virgül, nokta, eksik ondalık', () => {
  const rows = { '120': 120000, '120,000': 120000, '120.000': 120000, '120,5': 120500, '120.5': 120500,
    '120,05': 120050, '0,635': 635, ',5': 500, '120,': 120000, ' 14 ': 14000, '99999,999': 99999999, '0': 0 };
  for (const [t, g] of Object.entries(rows)) assert.equal(parseKg(t), g, t);
  assert.equal(parseKg(''), null);
  assert.equal(parseKg('   '), null);
  for (const t of ['-5', 'abc', '1,2,3', '1.250,5', ',', '.', '1,2345', '123456', '1e3'])
    assert.ok(Number.isNaN(parseKg(t)), t);
});

test('kayan noktada bozulan değerler gramda tam çıkar', () => {
  for (let g = 0; g <= 300000; g++) assert.equal(parseKg(formatKg(g)), g);
});

test('yazarken temizleme', () => {
  assert.equal(cleanKg('120.5'), '120,5');
  assert.equal(cleanKg('-120'), '120');
  assert.equal(cleanKg('1,25,'), '1,25');
  assert.equal(cleanKg('1,25.'), '1,25');
  assert.equal(cleanKg('120,12345'), '120,123');
  assert.equal(cleanKg('123456'), '12345');
  assert.equal(cleanKg('12 kg'), '12');
  assert.equal(cleanKg('1.250,500', true), '1250,500');
  assert.equal(cleanKg('120.500', true), '120,500');
});

test('biçimlendirme her zaman üç ondalık', () => {
  assert.equal(formatKg(0), '0,000');
  assert.equal(formatKg(5), '0,005');
  assert.equal(formatKg(14000), '14,000');
  assert.equal(formatKg(1151700), '1151,700');
});

test('eksik ve hatalı girişler', () => {
  const p = 14000;
  assert.equal(compute({ counts: c(), gross: null, pallet: p }).problem, 'empty');
  assert.equal(compute({ counts: c(6), gross: null, pallet: p }).problem, 'gross');
  assert.equal(compute({ counts: c(6), gross: NaN, pallet: p }).problem, 'gross');
  assert.equal(compute({ counts: c(), gross: 120000, pallet: p }).problem, 'boxes');
  assert.equal(compute({ counts: c(6), gross: 120000, pallet: null }).problem, 'pallet');
  assert.equal(compute({ counts: c(6), gross: 12000, pallet: p }).problem, 'low');
  assert.equal(compute({ counts: c(6), gross: 17810, pallet: p }).problem, 'low');
  assert.equal(compute({ counts: c(6), gross: 17811, pallet: p }).net, 1);
  for (const r of [compute({ counts: c(6), gross: 12000, pallet: p }), compute({ counts: c(), gross: null, pallet: p })])
    assert.equal(r.ok, false);
});

test('negatif veya bozuk koli adedi hesaba girmez', () => {
  const r = compute({ counts: { buyuk: -3, orta: 1.5, kucuk: NaN, cokkucuk: 2 }, gross: 50000, pallet: 14000 });
  assert.equal(r.boxCount, 2);
  assert.equal(r.boxTare, 800);
});
