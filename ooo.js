/* MIRO – nepřítomnost (OoO): půldenní kroky, lze plánovat dopředu a upravovat. Při OoO jdou e-maily záložnímu řešiteli. */
import { sb, state, staffList } from './state.js?v=36';
import { $, $$, esc, options, toast } from './util.js?v=36';

const pad = (n) => String(n).padStart(2, '0');
const half = (d) => new Date(Math.floor(d.getTime() / 1800000) * 1800000);
const dtl = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const show = (iso) => new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const nick = (id) => state.profiles.find((p) => p.id === id)?.full_name || '—';

export async function renderOoo() {
  const admin = state.me.role === 'admin';
  $('#main').innerHTML = '<div class="panel card"><small>Načítám…</small></div>';
  const { data, error } = await sb.from('ooo').select('*').gte('ends_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('starts_at');
  if (error) return toast(error.message, true);
  const rows = data || [], now = Date.now();
  const mine = (r) => r.user_id === state.me.id || admin;
  const n0 = half(new Date()), end0 = new Date(n0.getFullYear(), n0.getMonth(), n0.getDate() + 1);
  $('#main').innerHTML = `<div class="panel card"><h1 style="font-size:20px;margin-bottom:6px">Nepřítomnost (OoO)</h1>
    <p><small class="mut">Dokud jsi OoO, chodí upozornění na nové tickety záložnímu řešiteli okruhu. Čas se zaokrouhluje na půl hodiny, plánovat lze dopředu a záznam jde upravit.</small></p>
    <div class="addrow" style="margin:14px 0 6px">
      ${admin ? `<div class="field" style="margin:0"><div class="lbl">Kdo</div><div class="ctl"><select id="ou">${options(staffList().map((s) => [s.id, s.full_name]), state.me.id)}</select></div></div>` : ''}
      <div class="field" style="margin:0"><div class="lbl">Od</div><div class="ctl"><input type="datetime-local" id="of" step="1800" value="${dtl(n0)}"></div></div>
      <div class="field" style="margin:0"><div class="lbl">Do</div><div class="ctl"><input type="datetime-local" id="ot" step="1800" value="${dtl(end0)}"></div></div>
      <div class="field" style="margin:0"><div class="lbl">Poznámka</div><div class="ctl"><input id="on" maxlength="80" placeholder="nepovinné"></div></div>
      <button class="btn btn-primary" id="oadd">Uložit</button><button class="btn" id="onow" title="Od teď do konce dnešního dne">OoO teď (do konce dne)</button></div>
    <div id="om" class="msg"></div>
    <div class="tw"><table id="to"><thead><tr><th>Kdo</th><th>Od</th><th>Do</th><th>Poznámka</th><th>Stav</th><th></th></tr></thead><tbody>
    ${rows.map((r) => { const on = new Date(r.starts_at) <= now && now < new Date(r.ends_at), past = new Date(r.ends_at) <= now;
      return `<tr data-id="${r.id}"><td>${esc(nick(r.user_id))}</td><td>${show(r.starts_at)}</td><td>${show(r.ends_at)}</td><td>${esc(r.note || '')}</td><td>${on ? '<b style="color:var(--warn,#FFD27A)">OoO teď</b>' : past ? '<span class="mut">proběhlo</span>' : 'naplánováno'}</td>
      <td>${mine(r) ? `<button class="btn btn-ghost" data-edit="${r.id}">Upravit</button> <button class="btn btn-ghost" data-del="${r.id}">Smazat</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="mut">Nikdo není OoO ani naplánován.</td></tr>'}
    </tbody></table></div></div>`;
  let editId = null;
  const uid = () => (admin ? $('#ou').value : state.me.id);
  const save = async (rec) => {
    const { data: clash } = await sb.from('ooo').select('id').eq('user_id', rec.user_id).lt('starts_at', rec.ends_at).gt('ends_at', rec.starts_at);
    if ((clash || []).some((x) => x.id !== editId)) { $('#om').textContent = 'V tomto čase už má tento uživatel OoO zadané – upravte stávající záznam.'; return; }
    const q = editId ? sb.from('ooo').update(rec).eq('id', editId) : sb.from('ooo').insert(rec);
    const { error: e } = await q;
    if (e) { $('#om').textContent = e.message; return; }
    toast('Uloženo.'); renderOoo();
  };
  $('#oadd').onclick = () => {
    const s = $('#of').value && half(new Date($('#of').value)), e = $('#ot').value && half(new Date($('#ot').value));
    if (!s || !e || !(e > s)) { $('#om').textContent = 'Zkontrolujte časy – konec musí být po začátku.'; return; }
    save({ user_id: uid(), starts_at: s.toISOString(), ends_at: e.toISOString(), note: $('#on').value.trim() || null });
  };
  $('#onow').onclick = () => {
    const s = half(new Date()), e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
    editId = null; save({ user_id: uid(), starts_at: s.toISOString(), ends_at: e.toISOString(), note: $('#on').value.trim() || null });
  };
  $$('#to [data-del]').forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.from('ooo').delete().eq('id', b.dataset.del);
    if (e) return toast(e.message, true);
    toast('Smazáno.'); renderOoo();
  }));
  $$('#to [data-edit]').forEach((b) => (b.onclick = () => {
    const r = rows.find((x) => String(x.id) === b.dataset.edit); if (!r) return;
    editId = r.id; $('#of').value = dtl(half(new Date(r.starts_at))); $('#ot').value = dtl(half(new Date(r.ends_at))); $('#on').value = r.note || '';
    if (admin) $('#ou').value = r.user_id;
    $('#oadd').textContent = 'Uložit změnu'; $('#om').textContent = 'Upravujete záznam – upravte údaje nahoře a uložte.';
  }));
}
