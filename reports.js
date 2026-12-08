/* MIRO – reporty: filtry, KPI, rozpady a export CSV / XLS (podle nastavených filtrů). */
import { STATUS, formFor, fmtVal, statusText, statusClass } from './config.js?v=28';
import { sb, state, go, staffList } from './state.js?v=28';
import { $, $$, esc, code, fmt, dur, options, ymd, toast } from './util.js?v=28';
import { TICKET_SELECT } from './tickets.js?v=28';
import { loadSheetJs } from './attachments.js?v=28';

let rows = [];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const countBy = (key) => {
  const m = {};
  rows.forEach((t) => { const k = key(t); m[k] = (m[k] || 0) + 1; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};
const bars = (arr) => {
  const mx = Math.max(1, ...arr.map((x) => x[1]));
  return `<div class="bars">${arr.map(([n, v]) => `<div><span>${esc(n)}</span><i style="width:${(v / mx) * 100}%"></i><b>${v}</b></div>`).join('') || '<small>—</small>'}</div>`;
};

export function renderReport() {
  const R = state.report ||= { from: ymd(new Date(Date.now() - 30 * 864e5)), to: ymd(new Date()), status: '', cat: '', prefix: '', assignee: '', requester: '' };
  const field = (label, ctl) => `<div class="field" style="margin:0"><div class="lbl">${label}</div><div class="ctl">${ctl}</div></div>`;
  $('#main').innerHTML = `<div class="panel card"><h1>Reporty</h1>
    <div class="grid" style="margin-top:18px">
      ${field('Od', `<input type="date" id="rf" value="${R.from}">`)}
      ${field('Do', `<input type="date" id="rt" value="${R.to}">`)}
      ${field('Stav', `<select id="rs"><option value="">Všechny</option>${options(Object.entries(STATUS), R.status)}</select>`)}
      ${field('Kategorie', `<select id="rc"><option value="">Všechny</option>${options(state.cats.map((c) => [c.id, c.name]), R.cat)}</select>`)}
      ${field('Písmeno ID', `<select id="rp"><option value="">Všechna</option>${options([...new Set(state.cats.map((c) => c.prefix))].sort().map((p) => [p, p + ' – ' + state.cats.filter((c) => c.prefix === p).map((c) => c.name).join(', ')]), R.prefix)}</select>`)}
      ${field('Řešitel', `<select id="ra"><option value="">Všichni</option><option value="none" ${R.assignee === 'none' ? 'selected' : ''}>Nepřidělené</option>${options(staffList().map((p) => [p.id, p.full_name]), R.assignee)}</select>`)}
      ${field('Zadavatel', `<select id="rq"><option value="">Všichni</option>${options(state.profiles.map((p) => [p.id, p.full_name]), R.requester)}</select>`)}
    </div><div class="bar-exp" style="display:flex;gap:10px;align-items:center;margin-top:6px"><button class="btn" id="rexp">Export CSV</button><button class="btn" id="rxls">Export XLS</button><small class="mut">Export obsahuje přesně tickety podle nastavených filtrů výše.</small></div>
    <div id="rout"><small>Načítám…</small></div></div>`;
  [['rf', 'from'], ['rt', 'to'], ['rs', 'status'], ['rc', 'cat'], ['rp', 'prefix'], ['ra', 'assignee'], ['rq', 'requester']]
    .forEach(([id, k]) => ($('#' + id).onchange = (e) => { R[k] = e.target.value; runReport(); }));
  $('#rexp').onclick = exportCsv;
  $('#rxls').onclick = exportXls;
  runReport();
}

async function runReport() {
  const R = state.report;
  let q = sb.from('tickets').select(TICKET_SELECT).order('created_at', { ascending: false }).limit(5000);
  if (R.from) q = q.gte('created_at', new Date(R.from + 'T00:00:00').toISOString());
  if (R.to) q = q.lte('created_at', new Date(R.to + 'T23:59:59').toISOString());
  if (R.status) q = q.eq('status', R.status);
  if (R.cat) q = q.eq('category_id', R.cat);
  if (R.prefix) q = q.like('code', R.prefix + '-%');
  if (R.assignee === 'none') q = q.is('assignee_id', null); else if (R.assignee) q = q.eq('assignee_id', R.assignee);
  if (R.requester) q = q.eq('requester_id', R.requester);
  const { data, error } = await q;
  if (error) return toast(error.message, true);
  rows = data || [];

  const toStart = rows.filter((t) => t.started_at).map((t) => new Date(t.started_at) - new Date(t.created_at));
  const toDone = rows.filter((t) => t.completed_at).map((t) => new Date(t.completed_at) - new Date(t.created_at));
  const kpi = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  $('#rout').innerHTML = `<div class="kpis">
      ${kpi(rows.length, 'Celkem ticketů')}
      ${kpi(rows.filter((t) => t.status === 'new').length, 'Nezahájeno')}
      ${kpi(rows.filter((t) => t.status === 'in_progress').length, 'Probíhá')}
      ${kpi(rows.filter((t) => t.status === 'done').length, 'Dokončeno')}
      ${kpi(rows.filter((t) => t.status === 'cancelled').length, 'Zrušeno')}
      ${kpi(dur(avg(toStart)), 'Ø do zahájení')}
      ${kpi(dur(avg(toDone)), 'Ø doba řešení')}</div>
    <h3>Podle kategorie</h3>${bars(countBy((t) => t.category?.name || '—'))}
    <h3 style="margin-top:18px">Podle řešitele</h3>${bars(countBy((t) => t.assignee?.full_name || 'Nepřidělené'))}
    <h3 style="margin:18px 0 8px">Tickety (${rows.length})</h3><div class="tw"><table><thead><tr><th>Číslo</th><th>Název</th><th>Zadavatel</th><th>Řešitel</th><th>Stav</th><th>Vytvořeno</th><th>Zahájeno</th><th>Dokončeno</th></tr></thead><tbody>
    ${rows.map((t) => `<tr class="lnk" data-id="${t.id}"><td>${t.code}</td><td>${esc(t.title || t.category?.name)}</td><td>${esc(t.requester?.full_name)}</td><td>${esc(t.assignee?.full_name || '—')}</td><td><span class="st ${statusClass(t)}">${statusText(t)}</span></td><td>${fmt(t.created_at)}</td><td>${fmt(t.started_at)}</td><td>${fmt(t.completed_at)}</td></tr>`).join('')}</tbody></table></div>`;
  $$('#rout tr.lnk').forEach((tr) => (tr.onclick = () => { state.selId = tr.dataset.id; state.filters.status = 'all'; go('tickets'); }));
}

const HEAD = ['Číslo', 'Kategorie', 'Název', 'Údaje z formuláře', 'Popis', 'Místo', 'Zadavatel', 'Řešitel', 'Stav', 'Vytvořeno', 'Zahájeno', 'Dokončeno', 'Do zahájení (min)', 'Doba řešení (min)'];
function exportRows() {
  const min = (a, b) => (a && b ? Math.round((new Date(b) - new Date(a)) / 60000) : '');
  const fieldsText = (t) => formFor(t.category?.name).fields
    .filter((f) => !f.column && t.fields?.[f.key]).map((f) => `${f.label}: ${fmtVal(t.fields[f.key])}`).join(' | ');
  return rows.map((t) => [t.code, t.category?.name, t.title, fieldsText(t), t.description, t.place, t.requester?.full_name, t.assignee?.full_name, statusText(t),
    fmt(t.created_at), fmt(t.started_at), fmt(t.completed_at), min(t.created_at, t.started_at), min(t.created_at, t.completed_at)]);
}

function exportCsv() {
  const c = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  const blob = new Blob(['\ufeff' + [HEAD.map(c).join(';'), ...exportRows().map((l) => l.map(c).join(';'))].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `miro-${ymd(new Date())}.csv`; a.click();
}

async function exportXls() {
  const b = $('#rxls'), label = b.textContent; b.disabled = true; b.textContent = 'Připravuji…';
  try {
    await loadSheetJs();
    const ws = window.XLSX.utils.aoa_to_sheet([HEAD, ...exportRows().map((l) => l.map((v) => v ?? ''))]);
    ws['!cols'] = [9, 24, 44, 50, 60, 20, 22, 22, 12, 18, 18, 18, 12, 12].map((wch) => ({ wch }));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Tickety');
    window.XLSX.writeFile(wb, `miro-${ymd(new Date())}.xlsx`);
    toast(`Exportováno: ${rows.length}`);
  } catch (e) { toast('Export se nepodařil: ' + e.message, true); } finally { b.disabled = false; b.textContent = label; }
}
