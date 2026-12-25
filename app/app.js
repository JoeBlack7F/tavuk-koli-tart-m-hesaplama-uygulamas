'use strict';
{
const { BOXES, DEFAULT_PALLET, parseKg, cleanKg, formatKg, compute } = Calc;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const K = { records: 'tavuk.kayitlar', settings: 'tavuk.ayarlar', draft: 'tavuk.taslak' };

/* ---------- Kalıcı kayıt ---------- */
const store = (() => {
  const mem = {};
  let works = true;
  try { localStorage.setItem('tavuk.dene', '1'); localStorage.removeItem('tavuk.dene'); } catch { works = false; }
  return {
    get works() { return works; },
    read(key, fallback) {
      const raw = works ? localStorage.getItem(key) : mem[key];
      if (!raw) return fallback;
      try { return JSON.parse(raw) ?? fallback; } catch {
        try { localStorage.setItem(key + '.bozuk', raw); } catch {}
        return fallback;
      }
    },
    write(key, value) {
      const raw = JSON.stringify(value);
      if (!works) { mem[key] = raw; return true; }
      try { localStorage.setItem(key, raw); return true; } catch { return false; }
    },
  };
})();

/* Her işlem depodan taze okur; uygulama iki yerde açıksa kayıtlar birbirini ezmez. */
const records = {
  all() {
    const list = store.read(K.records, []);
    return Array.isArray(list) ? list.filter(r => r && r.id && r.counts && Number.isInteger(r.net)) : [];
  },
  find(id) { return id ? this.all().find(r => r.id === id) : undefined; },
  put(rec) {
    const list = this.all();
    const i = list.findIndex(r => r.id === rec.id);
    if (i < 0) list.push(rec); else list[i] = rec;
    const ok = store.write(K.records, list);
    if (!ok) toast('Kayıt yapılamadı: telefonun hafızası dolu. Eski tartımları silin.');
    else navigator.storage?.persist?.().catch(() => {});
    return ok;
  },
  remove(id) { store.write(K.records, this.all().filter(r => r.id !== id)); },
};

const settings = (() => {
  const s = store.read(K.settings, {});
  return {
    pallet: Number.isInteger(s.pallet) && s.pallet > 0 ? s.pallet : DEFAULT_PALLET,   // hiç 0 olmaz; paletsiz ayrı seçimdir
    palletOn: s.palletOn !== false,
    theme: ['light', 'dark'].includes(s.theme) ? s.theme : 'system',
  };
})();
const saveSettings = () => store.write(K.settings, settings);

/* ---------- Durum ---------- */
const noBoxes = () => Object.fromEntries(BOXES.map(b => [b.id, 0]));
const blankDraft = () => ({ id: null, name: '', counts: noBoxes(), gross: '', on: settings.palletOn, pallet: formatKg(settings.pallet), grossDone: false, last: 0, before: null });
const blankQuick = () => ({ id: null, name: '', counts: noBoxes(), gross: '', active: 'buyuk', fresh: true, done: false, on: settings.palletOn, pallet: settings.pallet });

const saved = store.read(K.draft, {});
const restore = (blank, old) => (old && old.counts ? { ...blank, ...old, counts: { ...blank.counts, ...old.counts } } : blank);
let draft = restore(blankDraft(), saved.main);
let quick = restore(blankQuick(), saved.quick);
let edit = null;            // geçmişten açılan kayıt
let view = 'tartim';
let openRec = null;         // geçmişte açık duran kayıt
let shown = 50;
let saveTimer = 0;

const work = () => edit || draft;
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40);
const values = w => ({ name: cleanName(w.name), counts: w.counts, gross: parseKg(w.gross), pallet: w.on ? parseKg(w.pallet) : 0 });
const saveDraft = () => store.write(K.draft, { main: draft, quick });
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const isBlank = w => !w.gross && !cleanName(w.name) && BOXES.every(b => !w.counts[b.id]);

/* İlk sürümde paletsiz tartım, palet ağırlığına 0 yazılarak yapılıyordu. */
if (saved.main && !('on' in saved.main)) draft.on = parseKg(draft.pallet) !== 0 || isBlank(draft);
if (saved.quick && !('on' in saved.quick)) quick.on = quick.pallet > 0 || !quick.id;
if (!(parseKg(draft.pallet) > 0)) draft.pallet = formatKg(settings.pallet);
if (!(quick.pallet > 0)) quick.pallet = settings.pallet;

function toRecord(v, r, id, time) {
  return { id: id || newId(), t: time || Date.now(), name: v.name, counts: { ...v.counts }, gross: v.gross, pallet: v.pallet, boxTare: r.boxTare, net: r.net };
}
const matches = (rec, v) => rec && (rec.name || '') === v.name && rec.gross === v.gross && rec.pallet === v.pallet && BOXES.every(b => (rec.counts[b.id] || 0) === v.counts[b.id]);

/* ---------- Yazılar ---------- */
const fTime = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const fDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const fDayYear = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const fFull = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const kg = g => (g == null || Number.isNaN(g) ? '—' : formatKg(g) + ' kg');
const sizeOf = g => (g >= 10000000 ? ' long xlong' : g >= 1000000 ? ' long' : '');
const palletText = g => (g === 0 ? 'Paletsiz' : kg(g));
const boxText = counts => BOXES.filter(b => counts[b.id]).map(b => `${counts[b.id]} ${b.short.toLocaleLowerCase('tr')}`).join(', ');

function problemText(r) {
  switch (r.problem) {
    case 'empty': return 'Adetleri ve kantar ağırlığını girin';
    case 'gross': return 'Kantar ağırlığını girin';
    case 'boxes': return 'Koli veya kasa girilmedi, kaydedilmedi';
    case 'pallet': return 'Palet ağırlığını girin';
    case 'low': return `Kantar, toplam daradan (${formatKg(r.tare)} kg) fazla olmalı`;
  }
  return '';
}

/* ---------- Bildirim ---------- */
let toastTimer = 0;
function toast(text, undo) {
  $('toastText').textContent = text;
  $('toastBtn').hidden = !undo;
  $('toastBtn').onclick = () => { hideToast(); undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 7000 : 4000);
}
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }

/* ---------- Ana ekran ---------- */
const CRATE = w => `<svg class="crate" width="${w}" viewBox="0 0 40 28" aria-hidden="true"><path d="M2 4h36l-3 22H5zM3 11h34M10 17h4M18 17h4M26 17h4"/></svg>`;
const KASA = '<svg class="crate" width="40" viewBox="0 0 40 28" aria-hidden="true"><path d="M3 3h34v22H3zM3 10h34M3 17.5h34M14.5 10v15M25.5 10v15"/></svg>';
const rows = {};
BOXES.forEach((b, i) => {
  const row = el('div', 'box');
  row.innerHTML = `${b.id === 'kasa' ? KASA : CRATE([42, 36, 30, 24][i])}
    <div class="name">${b.name}<small>${b.label.toUpperCase()}</small></div>
    <button type="button" class="dec" aria-label="${b.full} azalt"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
    <input id="n-${b.id}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" enterkeyhint="done" autocomplete="off" aria-label="${b.full} adedi">
    <button type="button" class="inc" aria-label="${b.full} artır"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>`;
  const [dec, input, inc] = row.querySelectorAll('button, input');
  const set = n => { touch(); work().counts[b.id] = Math.min(999, Math.max(0, n)); changed(); };
  dec.onclick = () => set(work().counts[b.id] - 1);
  inc.onclick = () => set(work().counts[b.id] + 1);
  input.oninput = () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 3);
    if (input.value !== digits) input.value = digits;
    set(Number(digits || 0));
  };
  input.addEventListener('blur', () => { input.value = work().counts[b.id]; });
  rows[b.id] = { row, dec, input };
  $('boxes').append(row);
});

/* Ağırlık alanı: yazarken temizler, çıkınca üç ondalığa tamamlar. */
function bindKg(input, onType, onLeave) {
  input.addEventListener('input', e => {
    const pos = input.selectionStart, raw = input.value;
    const text = cleanKg(raw, e.inputType === 'insertFromPaste');
    if (text !== raw) {
      input.value = text;
      if (text.length === raw.length) input.setSelectionRange(pos, pos);
    }
    onType(text);
  });
  input.addEventListener('blur', () => {
    const g = parseKg(input.value);
    if (Number.isInteger(g)) input.value = formatKg(g);
    else if (Number.isNaN(g)) input.value = '';
    onLeave(input.value);
  });
}

bindKg($('gross'), text => { touch(); work().gross = text; changed(); }, text => {
  work().gross = text;
  render();
  if (!edit) {
    autosave();
    if (parseKg(text) > 0) draft.grossDone = true;
    saveDraft();
  }
});
bindKg($('pallet'), text => { touch(); work().pallet = text; changed(); }, text => {
  const g = parseKg(text), rec = edit && records.find(edit.id);
  if (g > 0) {
    work().pallet = text;
    if (!edit && g !== settings.pallet) { settings.pallet = g; saveSettings(); }
  } else {                                  // silinirse ağırlık geri gelir, 0 yazmak paletsiz demektir
    work().pallet = formatKg((rec && rec.pallet) || settings.pallet);
    if (g === 0) setMode(false);
  }
  render();
  if (!edit) { autosave(); saveDraft(); }
});
/* İsim alanı. Önceki isimler, en yenisi başta, altında buton olarak çıkar.
   (Tarayıcının datalist önerisi, başka alandan geçince yazılanı yutabiliyordu.) */
function bindName(input, box, onType, onLeave) {
  let names = [];
  const suggest = all => {               // alan açılınca hepsi, yazdıkça uyanlar
    const q = cleanName(input.value).toLocaleLowerCase('tr');
    const hits = names.filter(n => { const l = n.toLocaleLowerCase('tr'); return l !== q && (all || l.includes(q)); }).slice(0, 6);
    box.replaceChildren(...hits.map(n => {
      const b = el('button', '', n);
      b.type = 'button';
      b.onclick = () => { input.value = n; onType(n); input.blur(); };
      return b;
    }));
    box.hidden = !hits.length;
  };
  box.addEventListener('mousedown', e => e.preventDefault());   // butona basınca alan kapanmasın
  input.addEventListener('focus', () => {
    names = [...new Set(records.all().sort((a, b) => b.t - a.t).map(r => r.name).filter(Boolean))];
    suggest(true);
  });
  input.addEventListener('input', () => { onType(input.value); suggest(); });
  input.addEventListener('blur', () => { box.hidden = true; onLeave(cleanName(input.value)); });
}
bindName($('name'), $('nameHints'), text => { touch(); work().name = text; changed(); }, text => {
  work().name = text;
  render();
  if (!edit) { autosave(); saveDraft(); }
});
function setMode(on) {
  touch();
  work().on = on;
  if (!edit) { settings.palletOn = on; saveSettings(); }
  changed();
}
for (const b of $('palletMode').children) b.onclick = () => setMode(b.dataset.on === '1');
const showMode = (box, on) => { for (const b of $(box).children) b.setAttribute('aria-pressed', (b.dataset.on === '1') === on); };

/* Ara verildikten sonraki ilk dokunuşta kaydın o anki hâlini sakla:
   kullanıcı "Yeni tartım"a basmadan sıradaki palete geçerse önceki kayıt geri konabilsin. */
function touch() {
  hideToast();
  if (edit) return;
  const now = Date.now();
  if (draft.id && now - draft.last > 10000) draft.before = records.find(draft.id) || null;
  draft.last = now;
}

function changed() {
  render();
  if (edit) return;
  saveDraft();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(autosave, 1000);
}

function autosave() {
  clearTimeout(saveTimer);
  if (edit) return;
  const v = values(draft), r = compute(v);
  if (!r.ok) return;
  const old = records.find(draft.id);
  if (old && matches(old, v)) return;
  if (old && draft.grossDone && old.gross !== v.gross) {
    if (document.activeElement !== $('gross')) askWhich();
    return;
  }
  const rec = toRecord(v, r, old && old.id, old && old.t);
  if (records.put(rec)) { draft.id = rec.id; saveDraft(); }
  render();
}

/* Kayıtlı bir tartımın kantar ağırlığı değişti: sıradaki palet mi, düzeltme mi?
   Pencere, onu tetikleyen dokunuş bittikten sonra açılır; `asking` arada ekranın temizlenmesini önler. */
let asking = false;
function askWhich() {
  if (asking) return;
  asking = true;
  setTimeout(() => {
    const old = records.find(draft.id), g = parseKg(draft.gross);
    if (!old || !(g > 0) || g === old.gross) { asking = false; return autosave(); }
    const keep = draft.before && draft.before.id === old.id ? draft.before : old;
    const finish = () => { asking = false; $('ask').close(); draft.before = null; autosave(); saveDraft(); render(); };
    $('askText').textContent = `Kayıtlı tartım ${formatKg(old.gross)} kg idi, şimdi ${formatKg(g)} kg yazdınız.`;
    $('askNewHint').textContent = `Önceki kayıt kalır: ${boxText(keep.counts)}, net ${formatKg(keep.net)} kg.`;
    $('askFixHint').textContent = `Önceki kayıt ${formatKg(g)} kg olarak değişir.`;
    $('askNew').onclick = () => { records.put(keep); draft.id = null; finish(); };
    $('askFix').onclick = () => { draft.grossDone = false; finish(); draft.grossDone = true; saveDraft(); };
    $('ask').oncancel = () => { asking = false; draft.gross = formatKg(old.gross); saveDraft(); render(); };
    $('ask').showModal();
    $('ask').focus();
  }, 60);
}

function render() {
  const w = work(), v = values(w), r = compute(v);
  for (const b of BOXES) {
    const n = w.counts[b.id], x = rows[b.id];
    if (document.activeElement !== x.input) x.input.value = n;
    x.dec.disabled = n === 0;
    x.row.classList.toggle('on', n > 0);
  }
  for (const id of ['gross', 'pallet', 'name']) if (document.activeElement !== $(id)) $(id).value = w[id];

  $('gross').classList.toggle('long', w.gross.length > 8);

  showMode('palletMode', w.on);
  $('palletEntry').hidden = !w.on;
  $('palletNone').hidden = w.on;

  $('panel').dataset.state = r.ok ? 'ok' : r.problem === 'low' ? 'err' : 'wait';
  const showNet = r.ok || r.problem === 'boxes';
  $('net').textContent = showNet ? formatKg(r.net) : '—';
  $('net').parentNode.className = 'net' + (showNet ? sizeOf(r.net) : ' none');
  $('sCount').textContent = r.boxCount;
  $('sBox').textContent = kg(r.boxTare);
  $('sPallet').textContent = palletText(v.pallet);
  $('sTare').textContent = kg(r.tare);
  $('sGross').textContent = v.gross ? kg(v.gross) : '—';

  let msg = problemText(r);
  if (r.ok && edit) msg = matches(records.find(edit.id), v) ? 'Kayıttaki değerler' : 'Değişiklik henüz kaydedilmedi';
  else if (r.ok) {
    const rec = records.find(draft.id);
    msg = matches(rec, v) ? `Geçmişe kaydedildi, ${fTime.format(rec.t)}` : 'Kaydediliyor';
  }
  $('msg').textContent = msg;
  $('primary').textContent = edit ? 'KAYDET' : 'YENİ TARTIM';
  $('editBar').hidden = !edit;
  $('mainTitle').hidden = !!edit;
  if (edit) $('editText').textContent = `${fFull.format(edit.t)} tartımı düzenleniyor`;
}

$('primary').onclick = () => {
  if (edit) return saveEdit();
  autosave();
  if (asking || isBlank(draft)) return;
  const old = draft, r = compute(values(old));
  draft = blankDraft();
  saveDraft();
  render();
  document.querySelector('#view-tartim .scroll').scrollTop = 0;
  const text = r.ok && old.id ? `Kaydedildi: net ${formatKg(r.net)} kg`
    : old.id ? 'Ekran temizlendi. Son geçerli tartım geçmişte duruyor.'
    : 'Eksik tartım kaydedilmedi, ekran temizlendi.';
  toast(text, () => { draft = old; saveDraft(); render(); });
};

/* ---------- Kayıt düzenleme ---------- */
function startEdit(rec) {
  edit = { id: rec.id, t: rec.t, name: rec.name || '', counts: { ...noBoxes(), ...rec.counts }, gross: formatKg(rec.gross), on: rec.pallet > 0, pallet: formatKg(rec.pallet || settings.pallet) };
  go('tartim');
}
function saveEdit() {
  const v = values(edit), r = compute(v);
  if (!r.ok) return toast(problemText(r));
  if (!records.put(toRecord(v, r, edit.id, edit.t))) return;
  release(edit.id);
  openRec = edit.id;
  edit = null;
  go('gecmis');
  toast('Değişiklik kaydedildi');
}
$('editCancel').onclick = () => { edit = null; go('gecmis'); };

/* Kayıt geçmişten değişti ya da silindiyse, aynı kaydı gösteren giriş ekranını boşalt. */
function release(id) {
  if (draft.id === id) draft = blankDraft();
  if (quick.id === id) quick = blankQuick();
  saveDraft();
}

/* ---------- Hızlı mod ---------- */
const typeBtns = {};
for (const b of BOXES) {
  const btn = el('button');
  btn.type = 'button';
  btn.innerHTML = `<span>${b.name}<small>${b.label.toUpperCase()}</small></span><b></b>`;
  btn.onclick = () => pick(b.id);
  typeBtns[b.id] = btn;
  $('types').insertBefore(btn, $('qPalletMode'));
}
$('qGross').onclick = () => pick('gross');
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>';
for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'sil']) {
  const btn = el('button', '', key);
  btn.type = 'button';
  btn.dataset.key = key;
  if (key === 'sil') { btn.innerHTML = BACK; btn.setAttribute('aria-label', 'Sil'); }
  if (key === ',') btn.setAttribute('aria-label', 'Virgül');
  btn.onclick = () => press(key);
  $('pad').append(btn);
}
function pick(id) { quick.active = id; quick.fresh = true; saveDraft(); renderQuick(); }
function press(key) {
  const a = quick.active;
  if (a === 'gross') {
    const base = quick.fresh && key !== 'sil' ? '' : quick.gross;
    quick.gross = key === 'sil' ? base.slice(0, -1) : cleanKg(base + (key === ',' && !base ? '0,' : key));
  } else if (key !== ',') {
    const base = quick.fresh && key !== 'sil' ? '' : String(quick.counts[a] || '');
    quick.counts[a] = Number((key === 'sil' ? base.slice(0, -1) : (base + key).slice(0, 3)) || 0);
  }
  quick.fresh = false;
  saveDraft();
  renderQuick();
}
const quickValues = () => ({ name: cleanName(quick.name), counts: quick.counts, gross: parseKg(quick.gross), pallet: quick.on ? quick.pallet : 0 });
const followSettings = () => { if (!quick.id) Object.assign(quick, { on: settings.palletOn, pallet: settings.pallet }); };
for (const b of $('qPalletMode').children) b.onclick = () => {
  quick.on = settings.palletOn = b.dataset.on === '1';
  saveSettings();
  saveDraft();
  renderQuick();
};

function renderQuick(error) {
  followSettings();
  showMode('qPalletMode', quick.on);
  $('quickEntry').hidden = quick.done;
  $('quickResult').hidden = !quick.done;
  for (const b of BOXES) {
    const on = quick.active === b.id, n = typeBtns[b.id].querySelector('b');
    typeBtns[b.id].setAttribute('aria-pressed', on);
    n.textContent = quick.counts[b.id];
    n.className = (quick.counts[b.id] ? '' : 'zero') + (on ? ' caret' : '');
  }
  const g = quick.active === 'gross';
  $('qGross').setAttribute('aria-pressed', g);
  $('qGrossVal').textContent = quick.gross || (g ? '' : '—');
  $('qGrossVal').className = g ? 'caret' : '';
  $('pad').querySelector('[data-key=","]').disabled = !g;
  $('qMsg').textContent = error || (quick.on ? `Düşülecek palet darası: ${formatKg(quick.pallet)} kg` : 'Palet düşülmez');
  $('qMsg').classList.toggle('err', !!error);
  if (!quick.done) return;
  const v = quickValues(), r = compute(v);
  $('qNet').textContent = formatKg(r.net);
  $('qNet').parentNode.className = 'net' + sizeOf(r.net);
  fillSum($('qSum'), v, r);
  if (document.activeElement !== $('qName')) $('qName').value = quick.name;
}
bindName($('qName'), $('qNameHints'), text => {
  quick.name = text;
  const rec = records.find(quick.id);
  if (rec) records.put({ ...rec, name: cleanName(text) });
  saveDraft();
}, text => { quick.name = text; saveDraft(); renderQuick(); });
function calcQuick() {
  followSettings();
  const v = quickValues(), r = compute(v);
  if (!r.ok) {
    if (r.problem === 'gross' || r.problem === 'low') pick('gross');
    else if (quick.active === 'gross') pick('buyuk');
    return renderQuick(r.problem === 'boxes' ? 'Koli veya kasa adedini girin' : problemText(r));
  }
  const old = records.find(quick.id);
  const rec = toRecord(v, r, old && old.id, old && old.t);
  if (!records.put(rec)) return;
  Object.assign(quick, { id: rec.id, done: true, gross: formatKg(v.gross) });
  saveDraft();
  renderQuick();
}
$('qCalc').onclick = calcQuick;
$('qFix').onclick = () => { quick.done = false; pick('gross'); };
$('qNew').onclick = () => { quick = blankQuick(); saveDraft(); renderQuick(); };
addEventListener('keydown', e => {
  if (view !== 'hizli' || quick.done || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9]$/.test(e.key)) press(e.key);
  else if (e.key === ',' || e.key === '.') press(',');
  else if (e.key === 'Backspace') press('sil');
  else if (e.key === 'Enter' && document.activeElement === document.body) calcQuick();
});

/* ---------- Geçmiş ---------- */
function fillSum(dl, v, r) {
  dl.textContent = '';
  const add = (k, x) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', x)); dl.append(d); };
  add('Brüt ağırlık', kg(v.gross));
  for (const b of BOXES) if (v.counts[b.id]) add(`${b.full}, ${b.label}`, `${v.counts[b.id]} adet`);
  add('Koli ve kasa sayısı', r.boxCount);
  add('Koli ve kasa darası', kg(r.boxTare));
  add('Palet darası', palletText(v.pallet));
  add('Toplam düşülen dara', kg(r.boxTare + v.pallet));
}
const dayKey = t => new Date(t).toDateString();

function renderHistory() {
  const list = records.all().sort((a, b) => b.t - a.t);
  const box = $('history');
  box.textContent = '';
  $('more').hidden = list.length <= shown;
  if (!list.length) {
    const e = el('div', 'empty');
    const b = el('button', 'calc', 'TARTIMA BAŞLA');
    b.type = 'button';
    b.onclick = () => go('tartim');
    e.append(el('p', '', 'Henüz kayıt yok. Koli adedi ve kantar ağırlığı girildiğinde tartım buraya kendiliğinden kaydedilir.'), b);
    box.append(e);
    return;
  }
  const totals = {};
  for (const r of list) {
    const d = (totals[dayKey(r.t)] ||= { n: 0, net: 0 });
    d.n++; d.net += r.net;
  }
  let last = '';
  for (const rec of list.slice(0, shown)) {
    const key = dayKey(rec.t);
    if (key !== last) {
      last = key;
      const h = el('h2', 'day', key === dayKey(Date.now()) ? 'Bugün' : (new Date(rec.t).getFullYear() === new Date().getFullYear() ? fDay : fDayYear).format(rec.t));
      h.append(el('span', '', `${totals[key].n} tartım, net ${formatKg(totals[key].net)} kg`));
      box.append(h);
    }
    box.append(recordCard(rec));
  }
}
function recordCard(rec) {
  const card = el('article', 'rec'), head = el('button'), open = rec.id === openRec;
  head.type = 'button';
  head.setAttribute('aria-expanded', open);
  const net = el('span', 'kg', formatKg(rec.net));
  net.append(el('small', '', ' kg'));
  const what = el('span', 'what');
  if (rec.name) what.append(el('span', 'who', rec.name));
  what.append(boxText(rec.counts) + (rec.pallet ? '' : ', paletsiz'));
  head.append(el('time', '', fTime.format(rec.t)), what, net);
  head.onclick = () => { openRec = open ? null : rec.id; renderHistory(); };
  card.append(head);
  if (open) {
    const more = el('div', 'more'), dl = el('dl', 'sum'), acts = el('div', 'acts');
    const when = el('div');
    fillSum(dl, rec, { boxCount: BOXES.reduce((s, b) => s + (rec.counts[b.id] || 0), 0), boxTare: rec.boxTare });
    when.append(el('dt', '', 'Tarih ve saat'), el('dd', '', fFull.format(rec.t)));
    dl.prepend(when);
    if (rec.name) {
      const who = el('div');
      who.append(el('dt', '', 'İsim'), el('dd', 'free', rec.name));
      dl.prepend(who);
    }
    const del = el('button', 'del', 'SİL'), ed = el('button', 'edit', 'DÜZENLE');
    del.type = ed.type = 'button';
    del.onclick = () => {
      records.remove(rec.id);
      if (edit && edit.id === rec.id) edit = null;
      release(rec.id);
      openRec = null;
      renderHistory();
      toast(`Silindi: net ${formatKg(rec.net)} kg`, () => { records.put(rec); renderHistory(); });
    };
    ed.onclick = () => startEdit(rec);
    acts.append(del, ed);
    more.append(dl, acts);
    card.append(more);
  }
  return card;
}
$('more').onclick = () => { shown += 100; renderHistory(); };

/* ---------- Ayarlar ---------- */
const PALLET_HINT = 'Paletli tartımlarda bu ağırlık düşülür. Eski kayıtlar değişmez.';
function hint(text, bad) { $('setPalletHint').textContent = text; $('setPalletHint').classList.toggle('err', !!bad); }
function setPallet(g) {
  if (g !== settings.pallet) {
    settings.pallet = g;
    saveSettings();
    if (!draft.id) { draft.pallet = formatKg(g); saveDraft(); }
    toast(`Palet darası ${formatKg(g)} kg oldu`);
  }
  renderSettings();
}
bindKg($('setPallet'), () => hint(PALLET_HINT), text => {
  const g = parseKg(text);
  if (g > 0) return setPallet(g);
  $('setPallet').value = formatKg(settings.pallet);
  hint(g === 0 ? `Ağırlık ${formatKg(settings.pallet)} kg olarak kaldı. Palet yoksa Tartım ekranında Paletsiz’i seçin.` : `Ağırlık yazılmadı, ${formatKg(settings.pallet)} kg olarak kaldı.`, true);
});
$('resetPallet').onclick = () => setPallet(DEFAULT_PALLET);

const darkPref = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = settings.theme !== 'system' ? settings.theme : darkPref.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0c1c29' : '#ffffff';
}
darkPref.addEventListener?.('change', applyTheme);
for (const b of $('theme').children) b.onclick = () => { settings.theme = b.dataset.t; saveSettings(); applyTheme(); renderSettings(); };

function renderSettings() {
  if (document.activeElement !== $('setPallet')) $('setPallet').value = formatKg(settings.pallet);
  hint(PALLET_HINT);
  $('resetPallet').hidden = settings.pallet === DEFAULT_PALLET;
  for (const b of $('theme').children) b.setAttribute('aria-pressed', b.dataset.t === settings.theme);
}

/* ---------- Bölümler ve geri tuşu ---------- */
function show(v) {
  view = v;
  for (const m of document.querySelectorAll('.view')) m.hidden = m.id !== 'view-' + v;
  for (const b of $('nav').children) b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (v === 'tartim') render();
  if (v === 'hizli') renderQuick();
  if (v === 'gecmis') renderHistory();
  if (v === 'ayarlar') renderSettings();
}
function go(v) {
  if (v === view) return show(v);
  if (view === 'tartim') { autosave(); if (asking) return; }
  const from = view;
  show(v);
  try {
    if (from === 'tartim') history.pushState({ v }, '');
    else if (v === 'tartim') history.back();
    else history.replaceState({ v }, '');
  } catch {}
}
addEventListener('popstate', e => { const v = (e.state && e.state.v) || 'tartim'; if (v !== view) show(v); });
for (const b of $('nav').children) b.onclick = () => { hideToast(); go(b.dataset.v); };

/* ---------- Klavye ---------- */
let focusedAt = 0;
/* Kantar, palet ve isim birlikte görünsün: klavye açıkken birinden diğerine doğrudan dokunulabilsin. */
function reveal(input) {
  const scroller = input.closest('#view-tartim .scroll');
  if (scroller && !input.closest('.box')) scroller.scrollTop = scroller.scrollHeight;
  input.scrollIntoView({ block: 'nearest' });
}
addEventListener('focusin', e => {
  if (e.target.tagName !== 'INPUT') return;
  focusedAt = Date.now();
  document.body.classList.add('typing');
  setTimeout(() => {
    if (document.activeElement !== e.target) return;
    if (!e.target.closest('.name')) e.target.select();
    reveal(e.target);
  }, 0);
});
addEventListener('focusout', () => document.body.classList.remove('typing'));
addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();   // aynı tuş vuruşu, açılan pencerenin butonuna basmasın
  e.target.blur();
});
/* Klavye telefonun geri tuşuyla kapatılınca alanı da kapat ki değer tamamlanıp kaydedilsin.
   Bir alandan diğerine geçerken klavye bir an kapanıp açılabilir; o yüzden bekleyip yeniden bakılır. */
let lastHeight = innerHeight, closeTimer = 0;
addEventListener('resize', () => {
  const a = document.activeElement, tall = innerHeight;
  if (a && a.tagName === 'INPUT') {
    if (tall - lastHeight > 120) {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (document.activeElement === a && innerHeight >= tall) a.blur();
      }, Math.max(500, 900 - (Date.now() - focusedAt)));
    } else reveal(a);
  }
  lastHeight = tall;
});

/* ---------- Açılış ---------- */
addEventListener('pagehide', autosave);
document.addEventListener('visibilitychange', () => { if (document.hidden) { autosave(); saveDraft(); } });
addEventListener('storage', e => { if (e.key === K.records) view === 'gecmis' ? renderHistory() : view === 'tartim' && render(); });

let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
$('installBox').hidden = !!standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; $('installHint').hidden = true; });
$('install').onclick = async () => { installEvent.prompt(); await installEvent.userChoice; $('install').hidden = true; $('installHint').hidden = false; };
addEventListener('appinstalled', () => { $('installBox').hidden = true; });

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => { $('offlineHint').textContent = 'Hazır. Uygulama internet olmadan açılır.'; })
    .catch(() => { $('offlineHint').textContent = 'Bu adreste kullanılamıyor.'; $('installBox').hidden = true; });
} else $('offlineHint').textContent = 'Bu adreste kullanılamıyor. Uygulama https adresinden açılmalı.';

try { if (history.state && history.state.v) history.replaceState(null, ''); } catch {}
applyTheme();
show('tartim');
autosave();
if (!store.works) toast('Bu tarayıcı kayıt tutmaya izin vermiyor. Kayıtlar kapatınca silinir.');
}
