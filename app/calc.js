/* Hesaplama çekirdeği. Bütün ağırlıklar gram cinsinden tam sayıdır. */
const Calc = (() => {
  const BOXES = [
    { id: 'buyuk', name: 'BÜYÜK', short: 'Büyük', full: 'Büyük koli', tare: 635, label: '635 gr' },
    { id: 'orta', name: 'ORTA', short: 'Orta', full: 'Orta koli', tare: 585, label: '585 gr' },
    { id: 'kucuk', name: 'KÜÇÜK', short: 'Küçük', full: 'Küçük koli', tare: 500, label: '500 gr' },
    { id: 'cokkucuk', name: 'ÇOK KÜÇÜK', short: 'Çok küçük', full: 'Çok küçük koli', tare: 400, label: '400 gr' },
    { id: 'kasa', name: 'KASA', short: 'Kasa', full: 'Kasa', tare: 2000, label: '2 kg' },
  ];
  const DEFAULT_PALLET = 14000;

  /* "120,5" -> 120500. Boşsa null, okunamıyorsa NaN. Ondalık kısım metin olarak işlenir. */
  function parseKg(text) {
    const s = String(text ?? '').trim();
    if (!s) return null;
    const m = /^(\d{0,5})(?:[.,](\d{0,3}))?$/.exec(s);
    if (!m || !(m[1] || m[2])) return NaN;
    return Number(m[1] || 0) * 1000 + Number((m[2] || '').padEnd(3, '0'));
  }

  /* Yazılırken geçersiz karakterleri ayıklar, noktayı virgüle çevirir. */
  function cleanKg(text, pasted = false) {
    let s = String(text);
    if (pasted && s.includes('.') && s.includes(',')) {
      const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      s = s.slice(0, last).replace(/[.,]/g, '') + ',' + s.slice(last + 1);
    }
    s = s.replace(/\./g, ',').replace(/[^\d,]/g, '');
    const i = s.indexOf(',');
    if (i < 0) return s.slice(0, 5);
    return s.slice(0, i).slice(0, 5) + ',' + s.slice(i + 1).replace(/,/g, '').slice(0, 3);
  }

  function formatKg(grams) {
    const abs = Math.abs(grams);
    return (grams < 0 ? '-' : '') + Math.floor(abs / 1000) + ',' + String(abs % 1000).padStart(3, '0');
  }

  const count = n => (Number.isInteger(n) && n > 0 ? n : 0);

  function compute({ counts, gross, pallet }) {
    let boxCount = 0, boxTare = 0;
    for (const b of BOXES) {
      const n = count(counts[b.id]);
      boxCount += n;
      boxTare += n * b.tare;
    }
    const hasGross = Number.isInteger(gross) && gross > 0;
    const hasPallet = Number.isInteger(pallet) && pallet >= 0;
    const tare = hasPallet ? boxTare + pallet : null;
    const net = hasGross && hasPallet ? gross - tare : null;
    let problem = null;
    if (!hasPallet) problem = 'pallet';
    else if (!hasGross) problem = boxCount || Number.isNaN(gross) || gross === 0 ? 'gross' : 'empty';
    else if (net <= 0) problem = 'low';
    else if (!boxCount) problem = 'boxes';
    return { boxCount, boxTare, tare, net, problem, ok: !problem };
  }

  return { BOXES, DEFAULT_PALLET, parseKg, cleanKg, formatKg, compute };
})();
if (typeof module !== 'undefined') module.exports = Calc;
