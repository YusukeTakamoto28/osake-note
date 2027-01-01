'use strict';
/* ---- お酒の種類：初期値やボタンを変えたいときはここを編集する ----
   [表示名, 絵文字, 度数の初期値, [[ボタン名, mL], …]]（先頭の量が初期値） */
const KINDS = {
  beer: ['ビール', '🍺', 5, [['缶 350', 350], ['缶 500', 500], ['中ジョッキ 400', 400], ['グラス 200', 200]]],
  sake: ['日本酒', '🍶', 15, [['1合 180', 180], ['グラス 90', 90], ['おちょこ 45', 45]]],
  wine: ['ワイン', '🍷', 12, [['グラス 125', 125], ['ハーフ 375', 375], ['ボトル 750', 750]]],
  highball: ['ハイボール', '🥃', 7, [['缶・グラス 350', 350], ['缶 500', 500]]],
  whisky: ['ウイスキー', '🥃', 40, [['シングル 30', 30], ['ダブル 60', 60]]],
  chuhai: ['サワー・酎ハイ', '🍋', 5, [['缶・グラス 350', 350], ['缶 500', 500]]],
  shochu: ['焼酎', '🍠', 25, [['原液 60', 60], ['原液 90', 90], ['1合 180', 180]]],
  umeshu: ['梅酒・果実酒', '🍑', 12, [['グラス 90', 90], ['1合 180', 180]]],
  cocktail: ['カクテル', '🍸', 5, [['グラス 200', 200], ['ショート 90', 90]]],
  other: ['その他', '🥂', 5, [['グラス 200', 200], ['ショート 90', 90]]]
};
const $ = id => document.getElementById(id);
const kindOf = r => KINDS[r.kind] || KINDS.other;
const nameOf = r => r.name || kindOf(r)[0];
const grams = r => r.vol * r.abv / 100 * 0.8;
const sum = a => a.reduce((s, r) => s + grams(r), 0);
const pad = n => String(n).padStart(2, '0');
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
const dayKey = t => dayStart(t).getTime();
const localISO = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const WD = '日月火水木金土';
const md = d => `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`;
/** 文字列は必ずテキストとして挿入する要素生成関数 */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? n[k] = v : n.setAttribute(k, v);
  n.append(...kids.filter(k => k != null));
  return n;
}
function toast(msg) {
  const t = $('toast');
  if ($('dlg').open) $('dlg').append(t); else document.body.append(t);
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.id); toast.id = setTimeout(() => { t.hidden = true; }, 3500);
}

/** アプリ内の確認画面．「はい」にあたるボタンを押したときだけ true を返す */
function ask(msg, yes) {
  return new Promise(ok => {
    const d = $('ask');
    $('askMsg').textContent = msg; $('askYes').textContent = yes; d.returnValue = '';
    d.onclose = () => ok(d.returnValue === 'yes');
    d.showModal();
  });
}

/* ---- 保存（IndexedDB）：記録と写真を別々に持ち，一覧を軽くする ---- */
let dbPromise;
function db() {
  return dbPromise ||= new Promise((ok, ng) => {
    const q = indexedDB.open('osake-note', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('drinks', { keyPath: 'id' }); q.result.createObjectStore('photos'); };
    q.onsuccess = () => { q.result.onclose = () => { dbPromise = null; }; ok(q.result); };
    q.onerror = () => { dbPromise = null; ng(q.error); };
  });
}
/** 1つのトランザクションで実行する．途中で失敗したら全体が取り消される */
async function tx(mode, work) {
  const d = await db();
  return new Promise((ok, ng) => {
    const t = d.transaction(['drinks', 'photos'], mode);
    const req = work(t.objectStore('drinks'), t.objectStore('photos'));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = t.onabort = () => ng(t.error);
  });
}
let drinks = [], photoIds = new Set();
async function reload() {
  const all = await tx('readonly', d => d.getAll());
  const keys = await tx('readonly', (d, p) => p.getAllKeys());
  drinks = all.sort((a, b) => b.date - a.date); photoIds = new Set(keys);
  render();
}

/* ---- 一覧 ---- */
function renderLog() {
  const norm = s => s.normalize('NFKC').toLowerCase();
  const q = norm($('q').value.trim());
  const hits = q ? drinks.filter(r => norm([r.name, kindOf(r)[0], r.memo].join('\n')).includes(q)) : drinks;
  const box = $('log'); box.replaceChildren();
  if (!hits.length) {
    box.append(el('p', { className: 'empty' }, drinks.length ? '見つかりませんでした．' : 'まだ記録がありません．「＋ 記録する」から最初の1杯をどうぞ．'));
    return;
  }
  const groups = new Map();
  for (const r of hits) { const k = dayKey(r.date); groups.has(k) ? groups.get(k).push(r) : groups.set(k, [r]); }
  for (const [k, rs] of groups) {
    const d = new Date(k);
    box.append(el('div', { className: 'day' }, el('span', {}, `${d.getFullYear()}年${md(d)}`), el('span', {}, `${rs.length}杯・${sum(rs).toFixed(0)} g`)));
    box.append(el('div', { className: 'list' }, ...rs.map(r => {
      const b = el('button', { className: 'row', type: 'button' },
        el('span', { className: 'e', ariaHidden: 'true' }, kindOf(r)[1]),
        el('div', { className: 'b' }, el('div', { className: 'n' }, nameOf(r)),
          el('div', { className: 's' }, `${r.vol} mL・${r.abv}%・純アルコール ${grams(r).toFixed(1)} g`),
          r.rating ? el('div', { className: 'stars', role: 'img', ariaLabel: `評価 ${r.rating}` }, '★'.repeat(r.rating)) : null),
        photoIds.has(r.id) ? el('span', { role: 'img', ariaLabel: '写真あり' }, '📷') : null);
      b.onclick = () => openForm(r);
      return b;
    })));
  }
}

/* ---- 集計 ---- */
let period = 'week', shift = 0;
function range() {
  const t = dayStart(Date.now());
  return period === 'week'
    ? [new Date(t.getFullYear(), t.getMonth(), t.getDate() - t.getDay() + 7 * shift), new Date(t.getFullYear(), t.getMonth(), t.getDate() - t.getDay() + 7 * shift + 7)]
    : [new Date(t.getFullYear(), t.getMonth() + shift, 1), new Date(t.getFullYear(), t.getMonth() + shift + 1, 1)];
}
function renderStats() {
  const [a, b] = range(), hits = drinks.filter(r => a <= r.date && r.date < b), days = [];
  for (let d = new Date(a); d < b; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const rs = hits.filter(r => dayKey(r.date) === d.getTime());
    days.push({ d, n: rs.length, g: sum(rs) });
  }
  const last = days[days.length - 1].d;
  const title = period === 'week' ? `${md(a)}〜${md(last)}` : `${a.getFullYear()}年${a.getMonth() + 1}月`;
  const seg = el('div', { className: 'seg' }, ...[['week', '週'], ['month', '月']].map(([k, t]) => {
    const x = el('button', { type: 'button', 'aria-pressed': String(period === k) }, t);
    x.onclick = () => { period = k; shift = 0; renderStats(); }; return x;
  }));
  const prev = el('button', { type: 'button', ariaLabel: '前の期間', onclick: () => { shift--; renderStats(); } }, '‹');
  const next = el('button', { type: 'button', ariaLabel: '次の期間', disabled: shift >= 0, onclick: () => { shift++; renderStats(); } }, '›');
  const num = (k, v) => el('div', { className: 'card' }, el('div', { className: 'k' }, k), el('div', { className: 'v' }, v));
  const today = dayKey(Date.now());
  const read = el('p', { id: 'read', role: 'status' }, '棒をタップすると，その日の量を表示します．');
  const counts = Object.entries(KINDS).map(([k, v]) => [v, hits.filter(r => kindOf(r) === v)]).filter(x => x[1].length).sort((x, y) => y[1].length - x[1].length);
  $('stats').replaceChildren(seg, el('div', { className: 'period' }, prev, el('strong', {}, title), next),
    el('div', { className: 'nums' }, num('飲んだ数', `${hits.length}杯`), num('純アルコール', `${sum(hits).toFixed(0)} g`),
      num('飲んだ日', `${days.filter(x => x.n).length}日`), num('記録のない日', `${days.filter(x => !x.n && x.d.getTime() <= today).length}日`)),
    el('h2', {}, '1日ごとの純アルコール量（g）'),
    el('div', { className: 'card' }, read, chart(days, read),
      el('details', {}, el('summary', {}, '表で見る'), el('table', {}, el('tr', {}, el('th', {}, '日'), el('th', {}, '杯数'), el('th', {}, 'g')),
        ...days.filter(x => x.n).map(x => el('tr', {}, el('td', {}, md(x.d)), el('td', {}, String(x.n)), el('td', {}, x.g.toFixed(1))))))),
    ...(counts.length ? [el('h2', {}, '種類別'), el('div', { className: 'card' }, el('table', {}, el('tr', {}, el('th', {}, '種類'), el('th', {}, '杯数'), el('th', {}, 'g')),
      ...counts.map(([v, rs]) => el('tr', {}, el('td', {}, `${v[1]} ${v[0]}`), el('td', {}, String(rs.length)), el('td', {}, sum(rs).toFixed(0))))))] : []));
}
function chart(days, read) {
  const W = 340, H = 180, L = 30, B = 22, T = 10, NS = 'http://www.w3.org/2000/svg';
  const s = (t, a, txt) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (txt != null) n.textContent = txt; return n; };
  const max = Math.max(...days.map(x => x.g), 1);
  const step = [5, 10, 20, 50, 100, 200, 500, 1000].find(x => max / x <= 4) || Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step, y = g => T + (H - T - B) * (1 - g / top), slot = (W - L) / days.length, w = Math.min(24, slot - 2);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': '1日ごとの純アルコール量の棒グラフ' });
  for (let g = 0; g <= top; g += step) svg.append(s('line', { x1: L, x2: W, y1: y(g), y2: y(g), stroke: 'var(--line)' }), s('text', { x: L - 5, y: y(g) + 4, 'text-anchor': 'end' }, g));
  days.forEach((x, i) => {
    const cx = L + slot * (i + .5), h = y(0) - y(x.g), r = Math.min(4, w / 2, h);
    if (x.g > 0) svg.append(s('path', { d: `M${cx - w / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`, fill: 'var(--amber)' }));
    if (days.length === 7 || i % 5 === 0) svg.append(s('text', { x: cx, y: H - 6, 'text-anchor': 'middle' }, days.length === 7 ? WD[x.d.getDay()] : x.d.getDate()));
    const hit = s('rect', { class: 'hit', x: cx - slot / 2, y: 0, width: slot, height: H });
    const show = () => { read.textContent = `${md(x.d)}：${x.n}杯・${x.g.toFixed(1)} g`; };
    hit.addEventListener('click', show); hit.addEventListener('pointerenter', show); svg.append(hit);
  });
  return svg;
}

/* ---- 入力 ---- */
let editing = null, rating = 0, photo = null, photoJob = 0, initial = '';
const num = id => { const t = $(id).value.normalize('NFKC').replace(',', '.').trim(); return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN; };
const formState = () => JSON.stringify([...['kind', 'name', 'vol', 'abv', 'date', 'memo'].map(i => $(i).value), rating, photo]);
function valid() {
  const v = num('vol'), a = num('abv');
  return v > 0 && v <= 10000 && a >= 0 && a <= 100 && !Number.isNaN(new Date($('date').value).getTime());
}
function refreshForm() {
  const v = num('vol'), a = num('abv');
  $('calc').textContent = v > 0 && v <= 10000 && a >= 0 && a <= 100 ? `純アルコール 約 ${grams({ vol: v, abv: a }).toFixed(1)} g`
    : '量は0より大きく10000以下，度数は0以上100以下の数で入力してください．';
  $('save').disabled = !valid();
  $('preview').hidden = $('unpick').hidden = !photo;
  if (photo) $('preview').src = photo; else $('preview').removeAttribute('src');
  $('pick').textContent = photo ? '写真を変える' : '写真を選ぶ';
  [...$('rating').children].forEach((x, i) => { x.textContent = i < rating ? '★' : '☆'; x.setAttribute('aria-pressed', String(i < rating)); });
}
function renderPresets() {
  $('presets').replaceChildren(...KINDS[$('kind').value][3].map(([t, v]) => el('button', { type: 'button', onclick: () => { $('vol').value = v; refreshForm(); } }, t)));
}
async function openForm(r) {
  let saved = null;
  if (r && photoIds.has(r.id)) {
    try { saved = await tx('readonly', (d, p) => p.get(r.id)); } catch { toast('写真を読み込めませんでした．'); return; }
  }
  if ($('dlg').open) return;
  editing = r || null; photo = saved || null; rating = r ? r.rating : 0; photoJob++;
  const k = r && KINDS[r.kind] ? r.kind : r ? 'other' : 'beer';
  $('kind').value = k; $('name').value = r ? r.name : ''; $('memo').value = r ? r.memo : '';
  $('vol').value = r ? r.vol : KINDS[k][3][0][1]; $('abv').value = r ? r.abv : KINDS[k][2];
  $('date').value = localISO(r ? r.date : Date.now());
  $('dlgTitle').textContent = r ? '記録の編集' : '新しい記録'; $('del').hidden = !r;
  const seen = new Set(), rec = drinks.filter(x => { const key = x.kind + '/' + x.name; return !seen.has(key) && seen.add(key); }).slice(0, 8);
  $('recentBox').hidden = !!r || !rec.length;
  $('recent').replaceChildren(...rec.map(x => el('button', { type: 'button', onclick: () => {
    $('kind').value = KINDS[x.kind] ? x.kind : 'other'; $('name').value = x.name; $('vol').value = x.vol; $('abv').value = x.abv; renderPresets(); refreshForm();
  } }, `${kindOf(x)[1]} ${nameOf(x)}`)));
  renderPresets(); refreshForm(); initial = formState();
  $('dlg').showModal(); document.querySelector('.fields').scrollTop = 0;
}
async function closeForm() { if (formState() === initial || await ask('入力した内容を保存せずに閉じますか？', '閉じる')) $('dlg').close(); }
$('kind').append(...Object.entries(KINDS).map(([k, v]) => el('option', { value: k }, `${v[1]} ${v[0]}`)));
$('kind').onchange = () => { if (!editing) { const k = KINDS[$('kind').value]; $('vol').value = k[3][0][1]; $('abv').value = k[2]; } renderPresets(); refreshForm(); };
for (const i of ['vol', 'abv', 'date']) $(i).addEventListener('input', refreshForm);
$('rating').append(...[1, 2, 3, 4, 5].map(n => el('button', { type: 'button', ariaLabel: `星${n}`, onclick: () => { rating = rating === n ? 0 : n; refreshForm(); } })));
$('cancel').onclick = closeForm;
$('dlg').addEventListener('cancel', e => { if (e.target === $('dlg')) { e.preventDefault(); closeForm(); } });
$('pick').onclick = () => $('photo').click();
$('unpick').onclick = () => { photoJob++; photo = null; refreshForm(); };
$('photo').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const job = ++photoJob, url = URL.createObjectURL(f);
  $('save').disabled = true; $('pick').textContent = '読み込み中…';
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    if (job === photoJob) photo = c.toDataURL('image/jpeg', .8);
  } catch { if (job === photoJob) toast('写真を読み込めませんでした．'); }
  finally { URL.revokeObjectURL(url); if (job === photoJob) refreshForm(); }
};
$('form').onsubmit = async e => {
  e.preventDefault(); if (!valid() || $('save').disabled) return;
  const dateText = $('date').value;
  const r = { id: editing ? editing.id : Date.now().toString(36) + Math.random().toString(36).slice(2), kind: $('kind').value, name: $('name').value.trim(), vol: num('vol'), abv: num('abv'),
    date: editing && dateText === localISO(editing.date) ? editing.date : new Date(dateText).getTime(), rating, memo: $('memo').value };
  $('save').disabled = true;
  try {
    await tx('readwrite', (d, p) => { d.put(r); photo ? p.put(photo, r.id) : p.delete(r.id); });
    $('dlg').close(); await reload(); toast('保存しました．');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (err) { $('save').disabled = false; toast('保存できませんでした．空き容量を確認してください．'); console.error(err); }
};
$('del').onclick = async () => {
  if (!editing || !await ask('この記録を削除しますか？元に戻せません．', '削除')) return;
  try { const id = editing.id; await tx('readwrite', (d, p) => { d.delete(id); p.delete(id); }); $('dlg').close(); await reload(); toast('削除しました．'); }
  catch { toast('削除できませんでした．'); }
};

/* ---- 書き出し・復元 ---- */
async function give(name, type, text) {
  const f = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(f), a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const stamp = () => localISO(Date.now()).slice(0, 10);
$('backup').onclick = async () => {
  try {
    const photos = {}, keys = await tx('readonly', (d, p) => p.getAllKeys()), vals = await tx('readonly', (d, p) => p.getAll());
    keys.forEach((k, i) => { photos[k] = vals[i]; });
    await give(`osake-note-${stamp()}.json`, 'application/json', JSON.stringify({ app: 'osake-note', version: 1, drinks, photos }));
  } catch (e) { toast('バックアップを作れませんでした．'); console.error(e); }
};
$('csv').onclick = () => {
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const rows = [...drinks].reverse().map(r => [localISO(r.date).replace('T', ' '), kindOf(r)[0], r.name, r.vol, r.abv, grams(r).toFixed(1), r.rating || '', r.memo].map(q).join(','));
  give(`osake-note-${stamp()}.csv`, 'text/csv', '\uFEFF' + ['日時,種類,名前,量(mL),度数(%),純アルコール(g),評価,メモ', ...rows].join('\r\n'));
};
$('restore').onclick = () => $('restoreFile').click();
const okDrink = r => r && typeof r.id === 'string' && r.id && typeof r.kind === 'string' && typeof r.name === 'string' && typeof r.memo === 'string'
  && Number.isFinite(r.vol) && r.vol > 0 && Number.isFinite(r.abv) && r.abv >= 0 && r.abv <= 100 && Number.isFinite(r.date) && Number.isInteger(r.rating) && r.rating >= 0 && r.rating <= 5;
$('restoreFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let j;
  try { j = JSON.parse(await f.text()); if (j.app !== 'osake-note' || !Array.isArray(j.drinks) || !j.drinks.every(okDrink)) throw 0; }
  catch { toast('お酒ノートのバックアップではないようです．'); return; }
  if (!await ask(`${j.drinks.length}件を復元します．同じ記録はバックアップの内容に置き換わり，ほかの記録は残ります．よろしいですか？`, '復元')) return;
  try {
    await tx('readwrite', (d, p) => { for (const r of j.drinks) {
      d.put({ id: r.id, kind: r.kind, name: r.name, vol: r.vol, abv: r.abv, date: r.date, rating: r.rating, memo: r.memo });
      const ph = j.photos && j.photos[r.id];
      typeof ph === 'string' && ph.startsWith('data:image/jpeg;base64,') ? p.put(ph, r.id) : p.delete(r.id);
    } });
    await reload(); toast('復元しました．');
  } catch { toast('復元できませんでした．'); }
};

/* ---- 画面 ---- */
let view = 'log';
function render() {
  for (const v of ['log', 'stats', 'data']) $('v-' + v).hidden = v !== view;
  document.querySelectorAll('nav button').forEach(b => b.dataset.v === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('add').hidden = view === 'data';
  if (view === 'log') renderLog();
  if (view === 'stats') renderStats();
  $('count').textContent = `現在の記録：${drinks.length}件（写真 ${photoIds.size}枚）`;
}
document.querySelectorAll('nav button').forEach(b => { b.onclick = () => { view = b.dataset.v; render(); scrollTo(0, 0); }; });
$('q').oninput = renderLog;
$('add').onclick = () => openForm();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('dlg').open) render(); });
$('install').hidden = !/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
reload().catch(e => { console.error(e); $('log').replaceChildren(el('p', { className: 'empty' }, '保存領域を開けませんでした．プライベートブラウズを使っていないか確認してください．')); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(console.error);
