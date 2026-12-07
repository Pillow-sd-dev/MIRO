/* MIRO – nepřítomnost (OoO): půldenní kroky, lze plánovat dopředu a upravovat. Při OoO jdou e-maily záložnímu řešiteli. */
import { sb, state, staffList } from './state.js?v=18';
import { $, $$, esc, options, toast } from './util.js?v=18';

const HALF = [['am', 'dopoledne'], ['pm', 'odpoledne']];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toStart = (day, h) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h === 'pm' ? 12 : 0); };
const toEnd = (day, h) => { const [y, m, d] = day.split('-').map(Number); return h === 'am' ? new Date(y, m - 1, d, 12) : new Date(y, m - 1, d + 1, 0); };
const fromStart = (iso) => { const d = new Date(iso); return [ymd(d), d.getHours() >= 12 ? 'pm' : 'am']; };
const fromEnd = (iso) => { const d = new Date(iso); if (d.getHours() === 0) { d.setDate(d.getDate() - 1); return [ymd(d), 'pm']; } return [ymd(d), d.getHours() <= 12 ? 'am' : 'pm']; };
const lbl = (day, h) => `${day.split('-').reverse().map(Number).slice(0, 2).join('. ')}. ${day.slice(0, 4)} ${h === 'am' ? 'dopoledne' : 'odpoledne'}`;
const nick = (id) => state.profiles.find((p) => p.id === id)?.full_name || '—';

export async function renderOoo() {
  const admin = state.me.role === 'admin';
  $('#main').innerHTML = '<div class="panel card"><small>Načítám…</small></div>';
  const { data, error } = await sb.from('ooo').select('*').gte('ends_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('starts_at');
  if (error) return toast(error.message, true);
  const rows = data || [], now = Date.now();
  const mine = (r) => r.user_id === state.me.id || admin;
  const today = ymd(new Date());
  $('#main').innerHTML = `<div class="panel card"><h1 style="font-size:20px;margin-bottom:6px">Nepřítomnost (OoO)</h1>
    <p><small class="mut">Dokud jsi OoO, chodí upozornění na nové tickety záložnímu řešiteli okruhu. Nejkratší doba je půl dne, plánovat lze dopředu a záznam jde upravit.</small></p>
    <div class="addrow" style="margin:14px 0 6px">
      ${admin ? `<div class="field" style="margin:0"><div class="lbl">Kdo</div><div class="ctl"><select id="ou">${options(staffList().map((s) => [s.id, s.full_name]), state.me.id)}</select></div></div>` : ''}
      <div class="field" style="margin:0"><div class="lbl">Od</div><div class="ctl"><input type="date" id="of" value="${today}"> <select id="ofh">${options(HALF, 'am')}</select></div></div>
      <div class="field" style="margin:0"><div class="lbl">Do</div><div class="ctl"><input type="date" id="ot" value="${today}"> <select id="oth">${options(HALF, 'pm')}</select></div></div>
      <div class="field" style="margin:0"><div class="lbl">Poznámka</div><div class="ctl"><input id="on" maxlength="80" placeholder="nepovinné"></div></div>
      <button class="btn btn-primary" id="oadd">Uložit</button><button class="btn" id="onow" title="Od začátku aktuální půlky dne do konce dne">OoO teď (do konce dne)</button></div>
    <div id="om" class="msg"></div>
    <div class="tw"><table id="to"><thead><tr><th>Kdo</th><th>Od</th><th>Do</th><th>Poznámka</th><th>Stav</th><th></th></tr></thead><tbody>
    ${rows.map((r) => { const [fd, fh] = fromStart(r.starts_at), [td, th] = fromEnd(r.ends_at), on = new Date(r.starts_at) <= now && now < new Date(r.ends_at), past = new Date(r.ends_at) <= now;
      return `<tr data-id="${r.id}"><td>${esc(nick(r.user_id))}</td><td>${lbl(fd, fh)}</td><td>${lbl(td, th)}</td><td>${esc(r.note || '')}</td><td>${on ? '<b style="color:var(--warn,#FFD27A)">OoO teď</b>' : past ? '<span class="mut">proběhlo</span>' : 'naplánováno'}</td>
      <td>${mine(r) ? `<button class="btn btn-ghost" data-edit="${r.id}">Upravit</button> <button class="btn btn-ghost" data-del="${r.id}">Smazat</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="mut">Nikdo není OoO ani naplánován.</td></tr>'}
    </tbody></table></div></div>`;
  let editId = null;
  const uid = () => (admin ? $('#ou').value : state.me.id);
  const save = async (rec) => {
    const q = editId ? sb.from('ooo').update(rec).eq('id', editId) : sb.from('ooo').insert(rec);
    const { error: e } = await q;
    if (e) { $('#om').textContent = e.message; return; }
    toast('Uloženo.'); renderOoo();
  };
  $('#oadd').onclick = () => {
    const s = toStart($('#of').value, $('#ofh').value), e = toEnd($('#ot').value, $('#oth').value);
    if (!$('#of').value || !$('#ot').value || !(e > s)) { $('#om').textContent = 'Zkontrolujte datumy – konec musí být po začátku (min. půl dne).'; return; }
    save({ user_id: uid(), starts_at: s.toISOString(), ends_at: e.toISOString(), note: $('#on').value.trim() || null });
  };
  $('#onow').onclick = () => {
    const n = new Date(), s = new Date(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours() >= 12 ? 12 : 0), e = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    editId = null; save({ user_id: uid(), starts_at: s.toISOString(), ends_at: e.toISOString(), note: $('#on').value.trim() || null });
  };
  $$('#to [data-del]').forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.from('ooo').delete().eq('id', b.dataset.del);
    if (e) return toast(e.message, true);
    toast('Smazáno.'); renderOoo();
  }));
  $$('#to [data-edit]').forEach((b) => (b.onclick = () => {
    const r = rows.find((x) => String(x.id) === b.dataset.edit); if (!r) return;
    const [fd, fh] = fromStart(r.starts_at), [td, th] = fromEnd(r.ends_at);
    editId = r.id; $('#of').value = fd; $('#ofh').value = fh; $('#ot').value = td; $('#oth').value = th; $('#on').value = r.note || '';
    if (admin) $('#ou').value = r.user_id;
    $('#oadd').textContent = 'Uložit změnu'; $('#om').textContent = 'Upravujete záznam – upravte údaje nahoře a uložte.';
  }));
}
