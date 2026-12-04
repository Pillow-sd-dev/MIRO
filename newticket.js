/* MIRO – formulář nového ticketu (pole podle kategorie, automatický název). */
import { formFor, buildTitle } from './config.js?v=12';
import { sb, state, go } from './state.js?v=12';
import { $, $$, esc, code, toast, ymd, kickEmails } from './util.js?v=12';
import { addFiles, uploadFiles, renderChips } from './attachments.js?v=12';

let files = [];
let catName = '';

export const hasNewForm = () => !!$('#nlist');
export async function pasteIntoNew(list) { await addFiles(files, list); renderChips($('#nlist'), files); }

/* ---------- vykreslení ---------- */
const lbl = (f) => `<div class="lbl">${esc(f.label)}${f.required ? ' <span class="star">*</span>' : ''}</div>`;
const hint = (f) => (f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '');

function fieldHtml(f) {
  const id = 'f_' + f.key, ph = esc(f.placeholder || '');
  let ctl;
  if (f.type === 'textarea') ctl = `<textarea class="ctl" id="${id}" rows="${f.rows || 4}" placeholder="${ph}"></textarea>`;
  else if (f.type === 'select') ctl = `<select class="ctl" id="${id}"><option value="">— vyberte —</option>${f.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
  else if (f.type === 'date') ctl = `<div class="datebox"><input type="date" id="${id}" value="${ymd(new Date())}"></div>`;
  else if (f.type === 'date-from') ctl = `<div class="datebox"><input type="date" id="${id}" value="${ymd(new Date())}"><label><input type="checkbox" id="${id}_zero"> Od počátku</label></div>`;
  else ctl = `<input class="ctl" id="${id}" placeholder="${ph}">`;
  return `<div class="field ${f.half ? 'half' : ''}" data-key="${f.key}">${lbl(f)}${ctl}${hint(f)}</div>`;
}

function readValues(form) {
  const v = {};
  for (const f of form.fields) {
    const el = $('#f_' + f.key);
    v[f.key] = f.type === 'date-from' && $('#f_' + f.key + '_zero').checked ? 'od počátku' : (el.value || '').trim();
  }
  return v;
}

function drawFields() {
  const form = formFor(catName);
  $('#fields').innerHTML = form.fields.map(fieldHtml).join('');
  $$('#fields input, #fields textarea, #fields select').forEach((el) => { el.oninput = el.onchange = updateTitle; });
  $$('#fields input[type=checkbox]').forEach((el) => {
    el.onchange = () => { $('#' + el.id.replace('_zero', '')).disabled = el.checked; updateTitle(); };
  });
  updateTitle();
}
function updateTitle() {
  if (!catName) { $('#ntitle').textContent = '—'; return; }
  $('#ntitle').textContent = buildTitle(catName, readValues(formFor(catName)));
}

export function renderNew() {
  files = []; catName = '';
  const catButtons = state.cats.map((c) => `<button type="button" data-name="${esc(c.name)}" data-id="${c.id}">${esc(c.name)}</button>`).join('');
  $('#main').innerHTML = `<div class="newwrap">
    <section class="form panel"><h1>Nový ticket</h1>
      <p class="mut" style="margin:4px 0 22px">Vyberte kategorii, formulář se přizpůsobí. Ticket se automaticky přidělí podle kategorie.</p>
      <div class="lbl" style="font-weight:500">Kategorie problému <span class="star">*</span></div>
      <div class="cats" id="cats">${catButtons}</div>
      <div id="fields" class="fields"></div>
      <div id="attblock" hidden>
        <div class="lbl" style="font-weight:500;margin-bottom:6px">Přílohy</div>
        <div id="drop" class="drop">Přetáhněte soubory, vložte screenshot přes Ctrl+V nebo <a id="npick">vyberte soubory</a><div style="font-size:12px;margin-top:4px">Maximálně 5 MB na soubor · obrázky, PDF, XLSX, DOCX</div><input type="file" id="nfile" multiple hidden></div>
        <div id="nlist" class="chips"></div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px"><button id="nsubmit" class="btn btn-primary" style="padding:12px 30px">Odeslat ticket</button><button class="btn btn-ghost" id="ncancel">Zrušit</button></div>
        <div id="nmsg" class="msg"></div>
      </div>
    </section>
    <aside>
      <div class="panel"><h2 style="font-size:16px;margin-bottom:8px">Název ticketu</h2>
        <div class="mut" style="font-size:12px">Vytvoří se automaticky z kategorie a vyplněných údajů:</div><div class="titlebox" id="ntitle">—</div></div>
      <div class="panel"><h2 style="font-size:16px;margin-bottom:12px">Co se stane po odeslání</h2><div class="steps">
        <div><b>1</b><span>Řešitel dostane upozornění v aplikaci i e-mailem.</span></div>
        <div><b>2</b><span>Stav sledujete přímo u ticketu: Nezahájeno, Probíhá, Dokončeno.</span></div>
        <div><b>3</b><span>Doplňující informace si s řešitelem píšete v komentářích.</span></div></div></div>
    </aside></div>`;

  $$('#cats button').forEach((b) => (b.onclick = () => {
    $$('#cats button').forEach((x) => x.classList.toggle('on', x === b));
    catName = b.dataset.name; $('#cats').dataset.id = b.dataset.id;
    $('#attblock').hidden = false; drawFields();
  }));
  const drop = $('#drop');
  $('#npick').onclick = () => $('#nfile').click();
  $('#nfile').onchange = async (e) => { await addFiles(files, [...e.target.files]); e.target.value = ''; renderChips($('#nlist'), files); };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async (e) => { e.preventDefault(); drop.classList.remove('over'); await addFiles(files, [...e.dataTransfer.files]); renderChips($('#nlist'), files); };
  $('#ncancel').onclick = () => go('tickets');
  $('#nsubmit').onclick = submit;
}

/* ---------- odeslání ---------- */
function validate(form, values) {
  let ok = true;
  $$('#fields .field').forEach((el) => el.classList.remove('invalid'));
  $$('#fields .field .hint.err').forEach((el) => el.remove());
  for (const f of form.fields) {
    if (!f.required || values[f.key]) continue;
    ok = false;
    const box = $(`#fields .field[data-key="${f.key}"]`);
    box.classList.add('invalid');
  }
  return ok;
}

async function submit() {
  const msg = $('#nmsg'), form = formFor(catName), values = readValues(form);
  msg.textContent = '';
  if (!validate(form, values)) { msg.textContent = 'Vyplňte povinná pole označená hvězdičkou.'; return; }

  const row = { id: crypto.randomUUID(), category_id: $('#cats').dataset.id, requester_id: state.me.id, description: '', place: null, fields: {} };
  for (const f of form.fields) {
    if (f.column) row[f.column] = values[f.key] || (f.column === 'description' ? '' : null);
    else if (values[f.key]) row.fields[f.key] = values[f.key];
  }
  row.title = buildTitle(catName, values);

  const btn = $('#nsubmit'); btn.disabled = true;
  const { error } = await sb.from('tickets').insert(row);
  if (error) { btn.disabled = false; msg.textContent = error.message; return; }
  await uploadFiles(row.id, null, files);
  kickEmails();
  const { data } = await sb.from('tickets').select('code').eq('id', row.id).maybeSingle();
  toast(`Ticket ${data ? data.code : ''} byl vytvořen.`);
  state.selId = row.id; state.filters.status = 'all'; go('tickets');
}
