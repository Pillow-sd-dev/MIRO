/* MIRO – seznam ticketů a detail (pohled řešitele / zadavatele). */
import { STATUS, STAFF_ROLES } from './config.js?v=23';
import { formFor, fmtVal } from './config.js?v=23';
import { sb, state, go, isStaff, staffList } from './state.js?v=23';
import { $, $$, esc, code, fmt, dur, options, debounce, toast, kickEmails } from './util.js?v=23';
import { loadSheetJs, addFiles, uploadFiles, renderChips, mountGallery, tilesHtml, mountTiles } from './attachments.js?v=23';
import { attachMentions, MENTION_RE } from './mentions.js?v=23';

export const TICKET_SELECT = '*, category:categories(name), requester:profiles!tickets_requester_id_fkey(full_name,email), assignee:profiles!tickets_assignee_id_fkey(full_name)';
let tickets = [];
let commentFiles = [];

/* ---------- pohled: seznam + detail ---------- */
export function renderTickets() {
  const F = state.filters;
  $('#main').innerHTML = `<div class="split ${state.selId ? 'show-detail' : ''}" id="split">
    <aside class="list panel"><div class="filters">
      <input id="fq" placeholder="Hledat: název, ID, popis, jméno, T-0001…" value="${esc(F.q)}">
      <div class="row"><select id="fs">${options([['active', 'Aktivní'], ['all', 'Všechny'], ...Object.entries(STATUS)], F.status)}</select>
      <select id="fc"><option value="">Všechny kategorie</option>${options(state.cats.map((c) => [c.id, c.name]), F.cat)}</select></div>
      <div class="row"><select id="fp" aria-label="Písmeno ID (druh problému)"><option value="">Všechna písmena ID</option>${options([...new Set(state.cats.map((c) => c.prefix))].sort().map((p) => [p, p + ' – ' + state.cats.filter((c) => c.prefix === p).map((c) => c.name).join(', ')]), F.prefix)}</select>
      ${isStaff() ? '<button class="btn" id="fx" type="button" title="Stáhne aktuálně vyfiltrované tickety do Excelu">Export XLS</button>' : ''}</div>
      ${isStaff() ? `<select id="fscope">${options([['all', 'Všechny tickety'], ['mine', 'Moje přidělené'], ['unassigned', 'Nepřidělené']], F.scope)}</select>` : ''}
    <small id="fcount" class="mut"></small></div><div id="items" class="items"></div></aside>
    <section class="detail panel" id="detail"><div class="empty">Vyberte ticket ze seznamu</div></section></div>`;
  $('#fq').oninput = debounce((e) => { F.q = e.target.value; if (F.q.trim()) { state.selId = null; $('#split').classList.remove('show-detail'); } loadTickets(); }, 300);
  $('#fs').onchange = (e) => { F.status = e.target.value; loadTickets(); };
  $('#fc').onchange = (e) => { F.cat = e.target.value; loadTickets(); };
  $('#fp').onchange = (e) => { F.prefix = e.target.value; loadTickets(); };
  if ($('#fx')) $('#fx').onclick = exportXls;
  if ($('#fscope')) $('#fscope').onchange = (e) => { F.scope = e.target.value; loadTickets(); };
  loadTickets();
  if (state.selId) loadDetail();
}

/* ---------- hledání ---------- */
/** Bez diakritiky a malými písmeny: „Rozdíl“ najde i „rozdil“. */
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Text, ve kterém se hledá: číslo, název, popis, místo, hodnoty polí formuláře, kategorie, lidé. */
const haystack = (t) => norm([t.code, t.title, t.description, t.place, ...Object.values(t.fields || {}),
  t.category?.name, t.requester?.full_name, t.assignee?.full_name].join(' '));

/** Filtruje načtené tickety všemi slovy z dotazu (AND); komentáře se hledají na serveru. */
async function applySearch(rows, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const raw = query.trim().replace(/[,()*\\%]/g, ' ').trim();
  let commentIds = new Set();
  if (raw) {
    const { data: cm } = await sb.from('ticket_comments').select('ticket_id').ilike('body', `%${raw}%`).limit(200);
    commentIds = new Set((cm || []).map((x) => x.ticket_id));
  }
  return rows.filter((t) => commentIds.has(t.id) || words.every((w) => haystack(t).includes(w)));
}

/* ---------- seznam ---------- */
async function fetchTickets(limit) {
  const F = state.filters;
  let q = sb.from('tickets').select(TICKET_SELECT).order('created_at', { ascending: false }).limit(limit);
  if (F.status === 'active') q = q.in('status', ['new', 'in_progress']); else if (F.status !== 'all') q = q.eq('status', F.status);
  if (F.cat) q = q.eq('category_id', F.cat);
  if (F.prefix) q = q.like('code', F.prefix + '-%');
  if (isStaff()) {
    if (F.scope === 'mine') q = q.eq('assignee_id', state.me.id);
    if (F.scope === 'unassigned') q = q.is('assignee_id', null);
  }
  const { data, error } = await q;
  if (error) { toast(error.message, true); return null; }
  return applySearch(data || [], F.q);
}

export async function loadTickets() {
  const rows = await fetchTickets(300);
  if (!rows) return;
  tickets = rows;
  drawList();
}

/** Export aktuálně vyfiltrovaných ticketů (stejné filtry i hledání jako v seznamu) do .xlsx. */
async function exportXls() {
  const b = $('#fx'); b.disabled = true; const label = b.textContent; b.textContent = 'Připravuji…';
  try {
    const rows = await fetchTickets(5000);
    if (!rows) return;
    await loadSheetJs();
    const d = (x) => (x ? new Date(x).toLocaleString('cs-CZ') : '');
    const data = rows.map((t) => ({
      ID: t.code, Kategorie: t.category?.name || '', Název: t.title || '', Stav: STATUS[t.status] || t.status,
      Zadavatel: t.requester?.full_name || '', Řešitel: t.assignee?.full_name || '',
      Vytvořeno: d(t.created_at), Zahájeno: d(t.started_at), Dokončeno: d(t.completed_at),
      Místo: t.place || '', Popis: t.description || '',
      'Pole formuláře': Object.entries(t.fields || {}).map(([k, v]) => `${k}: ${fmtVal(v)}`).join('; '),
    }));
    const ws = window.XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [8, 24, 44, 12, 22, 22, 18, 18, 18, 20, 60, 50].map((wch) => ({ wch }));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Tickety');
    window.XLSX.writeFile(wb, `MIRO-tickety-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast(`Exportováno: ${rows.length}`);
  } catch (e) { toast('Export se nepodařil: ' + e.message, true); } finally { b.disabled = false; b.textContent = label; }
}

const summary = (t) => {
  const cat = t.category?.name || '';
  const tail = (t.title || '').replace(cat + ' · ', '');
  return tail && tail !== cat ? tail : (t.description || '').replace(/\s+/g, ' ');
};

const itemHtml = (t) => `<button class="item ${t.id === state.selId ? 'sel' : ''}" data-id="${t.id}">
    <div class="l1"><span>${t.code} · ${esc(t.category?.name)}</span><span class="st ${t.status}">${STATUS[t.status]}</span></div>
    <div class="l2">${esc(summary(t))}</div>
    <div class="l3"><span>${esc(t.requester?.full_name)}${t.assignee ? ' → ' + esc(t.assignee.full_name) : ''}</span><span>${fmt(t.created_at)}</span></div></button>`;

function selectTicket(id) {
  state.selId = id; commentFiles = [];
  $('#split').classList.add('show-detail'); drawList(); loadDetail();
}

/** Bez vybraného ticketu zobrazí pravá strana výsledky hledání (stejné karty jako v seznamu). */
function drawPreview() {
  const d = $('#detail'), q = state.filters.q.trim();
  if (!d || state.selId) return;
  if (!q) { d.innerHTML = '<div class="empty">Vyberte ticket ze seznamu</div>'; return; }
  d.innerHTML = `<h3 class="res-h">Výsledky hledání „${esc(q)}“ · ${tickets.length}</h3>
    <div class="results">${tickets.map(itemHtml).join('') || '<div class="empty">Nic nenalezeno</div>'}</div>`;
  $$('.item', d).forEach((i) => (i.onclick = () => selectTicket(i.dataset.id)));
}

function drawList() {
  const el = $('#items');
  if (!el) return;
  if ($('#fcount')) $('#fcount').textContent = state.filters.q.trim() ? `Nalezeno: ${tickets.length}` : '';
  el.innerHTML = tickets.length ? tickets.map(itemHtml).join('') : '<div class="empty">Žádné tickety</div>';
  $$('.item', el).forEach((i) => (i.onclick = () => selectTicket(i.dataset.id)));
  drawPreview();
}

/* ---------- detail: stavební bloky ---------- */
const metaCell = (k, v) => `<div><div class="k">${esc(k)}</div><div class="v">${v}</div></div>`;

/** Hodnoty polí formuláře jako buňky tabulky nahoře (podle konfigurace kategorie). */
function formCells(t) {
  const form = formFor(t.category?.name);
  return form.fields
    .filter((f) => !f.column && (t.fields?.[f.key] || f.half))
    .map((f) => (t.fields?.[f.key] ? metaCell(f.label, esc(fmtVal(t.fields[f.key]))) : '<div></div>')).join('');   // prázdné „half“ pole drží místo, aby datum zůstalo pod ID 2
}
const placeCell = (t) => {
  if (!t.place) return '';
  const f = formFor(t.category?.name).fields.find((x) => x.column === 'place');
  return metaCell(f ? f.label : 'Místo sjednání', esc(t.place));
};

function infoTable(t) {
  const assignee = isStaff()
    ? `<select id="das" title="Předat jinému řešiteli"><option value="">— nepřidělen —</option>${options(staffList().map((p) => [p.id, p.full_name]), t.assignee_id)}</select>`
      + (t.assignee_id !== state.me.id && t.status !== 'done' ? '<button class="claim" id="claim" type="button" title="Převzít ticket a zahájit řešení">Převzít</button>' : '')
    : esc(t.assignee?.full_name || 'zatím nepřidělen');
  const problem = formCells(t) + placeCell(t);
  return `<div class="meta2 ${problem ? '' : 'solo'}">
    <div class="mt">
      ${metaCell('Zadavatel', esc(t.requester?.full_name))}
      ${metaCell('Řešitel', assignee)}
      ${metaCell('Vytvořeno', fmt(t.created_at))}
      ${metaCell('Zahájeno řešení', fmt(t.started_at))}
      ${metaCell('Dokončeno', fmt(t.completed_at))}
      ${metaCell('Do zahájení', t.started_at ? dur(new Date(t.started_at) - new Date(t.created_at)) : '—')}
      ${metaCell('Doba řešení', t.completed_at ? dur(new Date(t.completed_at) - new Date(t.created_at)) : '—')}
    </div>
    ${problem ? `<div class="mp">${problem}</div>` : ''}
  </div>`;
}

const statusControl = (t) => isStaff()
  ? `<div class="seg" role="group" aria-label="Stav ticketu">${Object.entries(STATUS).map(([k, l]) => `<button data-st="${k}" class="${k === t.status ? 'on' : ''}">${l}</button>`).join('')}</div>`
  : `<span class="st ${t.status}">${STATUS[t.status]}</span>`;

/** Text komentáře svýrazněnými @označeními (jen existující přezdívky). */
const bodyHtml = (text) => {
  const nicks = new Set(state.profiles.map((p) => String(p.nickname).toLowerCase()));
  return esc(text).replace(MENTION_RE, (m, n) => (nicks.has(n.toLowerCase()) ? `<span class="mention">${m}</span>` : m));
};

const commentHtml = (m, atts, canMove) => `<div class="cm ${m.is_internal ? 'int' : ''}" data-cmid="${m.id}">
  <div class="h"><span><b>${esc(m.author?.full_name)}</b>${m.is_internal ? '<span class="tag">interní</span>' : ''}</span><span>${fmt(m.created_at)}</span></div>
  <div class="b">${bodyHtml(m.body)}</div>
  ${atts.length ? `<div class="tiles">${tilesHtml(atts, canMove)}</div>` : ''}</div>`;

/* ---------- detail ---------- */
export async function loadDetail() {
  const id = state.selId;
  const keep = { text: $('#cbody')?.value, internal: $('#cint')?.checked };
  const [t, c, a, h] = await Promise.all([
    sb.from('tickets').select(TICKET_SELECT).eq('id', id).maybeSingle(),
    sb.from('ticket_comments').select('*, author:profiles(full_name,role)').eq('ticket_id', id).order('created_at'),
    sb.from('ticket_attachments').select('*').eq('ticket_id', id).order('created_at'),
    sb.from('ticket_status_history').select('*, who:profiles(full_name)').eq('ticket_id', id).order('changed_at'),
  ]);
  const d = $('#detail');
  if (!d || id !== state.selId) return;
  if (!t.data) { d.innerHTML = '<div class="empty">Ticket nenalezen.</div>'; return; }
  const k = t.data, all = a.data || [], ticketAtts = all.filter((x) => !x.comment_id), comments = c.data || [];
  const attsOf = (cid) => all.filter((x) => x.comment_id === cid);

  d.innerHTML = `
    <div class="dhead"><div><button class="btn btn-ghost back" id="back">← Seznam</button>
      <div class="code">${k.code} · vytvořeno ${fmt(k.created_at)}</div><h1>${esc(k.title || k.category?.name)}</h1></div>${statusControl(k)}</div>
    ${infoTable(k)}
    <div class="body-row">
      <div class="col-desc"><h3>Popis</h3><p class="desc">${esc(k.description) || '<span class="mut">Bez popisu.</span>'}</p></div>
      ${ticketAtts.length ? `<div class="col-att"><h3>Přílohy · ${ticketAtts.length}</h3><div id="gal"></div></div>` : ''}
    </div>
    <h3>Historie stavů</h3>
    <div class="hist">${(h.data || []).map((x) => `<div>${fmt(x.changed_at)} · ${x.from_status ? STATUS[x.from_status] + ' → ' : ''}<b>${STATUS[x.to_status]}</b> · ${esc(x.who?.full_name || '')}</div>`).join('')}</div>
    <h3>Komunikace</h3>
    ${comments.map((m) => commentHtml(m, attsOf(m.id), (a) => !m.is_internal && !ticketAtts.some((x) => x.storage_path === a.storage_path))).join('') || '<small>Zatím bez komentářů.</small>'}
    <div class="cform"><textarea id="cbody" rows="3" placeholder="Napište komentář… (screenshot vložíte přes Ctrl+V)"></textarea><div id="clist" class="chips" style="margin:0"></div>
      <div class="bar"><button class="btn" id="cadd" type="button">Přiložit soubor</button><input id="cfile" type="file" multiple hidden>
      ${isStaff() ? '<label><input type="checkbox" id="cint"> Interní poznámka (zadavatel ji neuvidí)</label>' : ''}<span class="spacer"></span><button id="csend" class="btn btn-primary">Odeslat</button></div></div>`;

  if (keep.text) $('#cbody').value = keep.text;
  if (keep.internal && $('#cint')) $('#cint').checked = true;
  renderChips($('#clist'), commentFiles);
  if (ticketAtts.length) mountGallery($('#gal'), ticketAtts);
  bindDetail(k);
  comments.forEach((m) => {
    const box = $(`[data-cmid="${m.id}"] .tiles`, d);
    if (box) mountTiles(box, attsOf(m.id), (a) => moveToTicket(k, a));
  });
  attachMentions($('#cbody'), () => state.profiles.filter((p) => p.active && p.id !== state.me.id
    && (STAFF_ROLES.includes(p.role) || (p.id === k.requester_id && !$('#cint')?.checked))));
}

async function updateTicket(id, patch) {
  const { error } = await sb.from('tickets').update(patch).eq('id', id);
  if (error) toast(error.message, true);
  else if (patch.status === 'done') kickEmails();
  loadDetail(); loadTickets();
}

/** Zkopíruje přílohu z komentáře mezi přílohy ticketu (v komentáři zůstává; soubor se neduplikuje). */
async function moveToTicket(t, a) {
  const { error } = await sb.from('ticket_attachments').insert({
    ticket_id: t.id, comment_id: null, storage_path: a.storage_path, filename: a.filename,
    size_bytes: a.size_bytes, mime_type: a.mime_type, uploaded_by: state.me.id,
  });
  if (error) toast(error.message, true); else toast('Příloha přesunuta k přílohám ticketu.');
  loadDetail();
}

function bindDetail(k) {
  const id = k.id;
  $('#back').onclick = () => { state.selId = null; $('#split').classList.remove('show-detail'); drawList(); };
  $$('[data-st]').forEach((b) => (b.onclick = () => updateTicket(id, { status: b.dataset.st })));
  if ($('#claim')) $('#claim').onclick = () => updateTicket(id, k.status === 'new' ? { assignee_id: state.me.id, status: 'in_progress' } : { assignee_id: state.me.id });
  if ($('#das')) $('#das').onchange = (e) => updateTicket(id, { assignee_id: e.target.value || null });
  $('#cadd').onclick = () => $('#cfile').click();
  $('#cfile').onchange = async (e) => { await addFiles(commentFiles, [...e.target.files]); e.target.value = ''; renderChips($('#clist'), commentFiles); };
  $('#csend').onclick = async () => {
    const body = $('#cbody').value.trim();
    if (!body && !commentFiles.length) return;
    const btn = $('#csend'); btn.disabled = true;
    const cid = crypto.randomUUID();
    const { error } = await sb.from('ticket_comments').insert({ id: cid, ticket_id: id, author_id: state.me.id, body: body || '(příloha)', is_internal: !!$('#cint')?.checked });
    if (error) { btn.disabled = false; return toast(error.message, true); }
    await uploadFiles(id, cid, commentFiles); commentFiles = [];
    kickEmails();
    $('#cbody').value = '';                     // loadDetail by jinak obnovil rozepsaný text
    loadDetail();
  };
}

/** Vložení screenshotu (Ctrl+V) do komentáře. */
export async function pasteIntoComment(files) {
  await addFiles(commentFiles, files);
  renderChips($('#clist'), commentFiles);
}
export const commentBoxFocused = () => document.activeElement?.id === 'cbody';
