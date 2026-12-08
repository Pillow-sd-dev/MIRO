/* MIRO – správa (jen administrátor): uživatelé a automatické přidělení kategorií. */
import { ROLE, STAFF_ROLES } from './config.js?v=45';
import { sb, state, staffList } from './state.js?v=45';
import { $, $$, esc, options, toast } from './util.js?v=45';

const saveOn = (rootSel, rowAttr, table, key) => $$(`${rootSel} [data-f]`).forEach((el) => (el.onchange = async () => {
  if (el.dataset.f === 'prefix') el.value = el.value.trim().toUpperCase();
  const val = el.type === 'checkbox' ? el.checked : (el.value || null);
  const { error } = await sb.from(table).update({ [el.dataset.f]: val }).eq(key, el.closest('tr').dataset[rowAttr]);
  toast(error ? error.message : 'Uloženo.', !!error);
  if (!error && table === 'categories') {
    const r = await sb.from('categories').select('*').eq('active', true).order('sort_order');
    state.cats = r.data || state.cats;
  }
}));

export async function renderAdmin() {
  $('#main').innerHTML = '<div class="panel card"><small>Načítám…</small></div>';
  const [u, g, p, c, cs] = await Promise.all([
    sb.from('allowed_users').select('*').order('created_at'), sb.from('groups').select('*').order('name'),
    sb.from('profiles').select('email,nickname'), sb.from('categories').select('*').order('sort_order'), sb.from('category_solvers').select('category_id,user_id,kind'),
  ]);
  const registered = new Set((p.data || []).map((x) => x.email)), nicks = new Map((p.data || []).map((x) => [x.email, x.nickname])), groups = g.data || [], users = u.data || [];
  const staff = staffList(), solversOf = (cid) => (cs.data || []).filter((x) => x.category_id === cid).sort((a, b) => (a.kind === 'primary' ? 0 : 1) - (b.kind === 'primary' ? 0 : 1)).map((x) => x.user_id), mainCount = (cid) => (cs.data || []).filter((x) => x.category_id === cid && x.kind === 'primary').length, kindOf = (cid, uid) => (cs.data || []).find((x) => x.category_id === cid && x.user_id === uid)?.kind || 'primary';
  const nameOf = (id) => staff.find((s) => s.id === id)?.full_name || '—';
  const field = (label, ctl) => `<div class="field" style="margin:0"><div class="lbl">${label}</div><div class="ctl">${ctl}</div></div>`;

  $('#main').innerHTML = `<div class="panel card"><h1 style="font-size:20px;margin-bottom:16px">Uživatelé</h1>
    <div class="tw"><table id="tu"><thead><tr><th>E-mail</th><th>Jméno</th><th>Přezdívka</th><th>Role</th><th>Skupina (při registraci)</th><th>Aktivní</th><th>Registrován</th></tr></thead><tbody>
    ${users.map((x) => `<tr data-e="${esc(x.email)}"><td>${esc(x.email)}</td><td>${esc(x.full_name)}</td><td>${esc(nicks.get(x.email) || '—')}</td>
      <td><select data-f="role">${options(Object.entries(ROLE), x.role)}</select></td>
      <td><select data-f="default_group_id"><option value="">—</option>${options(groups.map((y) => [y.id, y.name]), x.default_group_id)}</select></td>
      <td><input type="checkbox" data-f="active" ${x.active ? 'checked' : ''}></td><td>${registered.has(x.email) ? 'ano' : 'ne'}</td></tr>`).join('')}</tbody></table></div>
    <h3 style="margin:22px 0 10px">Přidat uživatele</h3><div class="addrow">
      ${field('E-mail', '<input id="ae" type="email">')}${field('Jméno', '<input id="an">')}
      ${field('Role', `<select id="ar">${options(Object.entries(ROLE), 'requester')}</select>`)}
      ${field('Skupina', `<select id="ag"><option value="">—</option>${options(groups.map((y) => [y.id, y.name]), groups[0]?.id)}</select>`)}
      <button id="aadd" class="btn btn-primary">Přidat</button></div><div id="am" class="msg"></div>
    <h1 style="font-size:20px;margin:32px 0 16px">Kategorie a automatické přidělení</h1>
    <div class="tw"><table id="tc"><thead><tr><th style="width:28px"></th><th>Kategorie</th><th>Písmeno ID</th><th>Řešitelé okruhu</th><th>Aktivní</th></tr></thead><tbody>
    ${(c.data || []).map((x) => `<tr data-c="${x.id}" draggable="false"><td><span class="grip" title="Přetažením změníte pořadí kategorií" aria-label="Změnit pořadí">⠿</span></td><td>${esc(x.name)}</td><td><input data-f="prefix" value="${esc(x.prefix)}" maxlength="3" style="width:64px;text-transform:uppercase" aria-label="Písmeno ID"></td><td><div class="solvers">${solversOf(x.id).map((uid) => `<span class="chip ${kindOf(x.id, uid)}"><button type="button" class="kind ${kindOf(x.id, uid)}" data-kind="${uid}" title="Kliknutím přepnete MAIN ↔ BACKUP. MAIN dostane upozornění vždy, BACKUP jen když jsou všichni MAIN OoO.">${kindOf(x.id, uid) === 'backup' ? 'BACKUP' : 'MAIN'}</button>${esc(nameOf(uid))}<button type="button" data-rm="${uid}" aria-label="Odebrat řešitele">×</button></span>`).join('')}
        ${staff.some((s) => !solversOf(x.id).includes(s.id))
          ? `${solversOf(x.id).length ? '<select class="addkind" aria-label="Priorita nového řešitele"><option value="primary">MAIN</option><option value="backup">BACKUP</option></select>' : '<small class="mut" title="Bez řešitele padají tickety na administrátory">→ admin</small><input type="hidden" class="addkind" value="primary">'}<select class="addsolver" aria-label="Přidat řešitele"><option value="">＋ Přidat řešitele</option>${options(staff.filter((s) => !solversOf(x.id).includes(s.id)).map((s) => [s.id, s.full_name]), '')}</select>`
          : '<small class="mut" title="Řešitelem může být uživatel s rolí Řešitel, Vedoucí nebo Administrátor">žádný další k dispozici</small>'}</div></td><td><input type="checkbox" data-f="active" ${x.active ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div>
    <h3 style="margin:22px 0 10px">Přidat kategorii</h3><div class="addrow">
      ${field('Název', '<input id="cn">')}${field('Písmeno ID', '<input id="cp" maxlength="3" placeholder="např. R" style="text-transform:uppercase">')}
      ${field('Skupina', `<select id="cg"><option value="">—</option>${options(groups.map((y) => [y.id, y.name]), groups[0]?.id)}</select>`)}
      ${field('Řešitel (další přidáte v tabulce)', `<select id="ca"><option value="">— zatím nikdo —</option>${options(staff.map((s) => [s.id, s.full_name]), '')}</select>`)}
      <button id="cadd" class="btn btn-primary">Přidat</button></div><div id="cm" class="msg"></div>
    <p><small>Řešitelem může být uživatel s rolí Řešitel, Vedoucí nebo Administrátor (roli změníte v tabulce Uživatelé). Řešitelé okruhu: MAIN jsou vždy řazeni první a dostanou upozornění (e-mail) na nový ticket; je-li jediný dostupný, přidělí se mu hned. BACKUP dostanou upozornění jen tehdy, když jsou všichni MAIN OoO (kliknutím na nálepku MAIN / BACKUP ji přepnete). Kategorie nikdy nemá BACKUP bez MAIN: odebráním posledního MAIN se BACKUPy stanou MAIN. Kategorie bez řešitele předává tickety administrátorům. Nepřítomnost se nastavuje v sekci OoO. Změna role a aktivity se projeví hned. Skupina se přiřadí při první registraci uživatele. Písmeno ID určuje řadu ticketů (R-0001…); kategorie se stejným písmenem sdílejí jednu řadu, změna se týká jen nových ticketů. Nová kategorie má univerzální formulář (Název a Popis); vlastní pole se nastavují v souboru config.js.</small></p></div>`;

  saveOn('#tu', 'e', 'allowed_users', 'email');
  saveOn('#tc', 'c', 'categories', 'id');
  const reload = () => { const y = scrollY; renderAdmin().then(() => scrollTo(0, y)); };
  let dragRow = null;
  $$('#tc .grip').forEach((g) => {
    const tr = g.closest('tr');
    g.onmousedown = () => (tr.draggable = true);
    tr.ondragstart = (e) => { dragRow = tr; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tr.dataset.c); tr.classList.add('dragging'); };
    tr.ondragend = () => { tr.draggable = false; tr.classList.remove('dragging'); $$('#tc tr.over').forEach((r) => r.classList.remove('over')); dragRow = null; };
    tr.ondragover = (e) => { if (!dragRow || dragRow === tr) return; e.preventDefault(); $$('#tc tr.over').forEach((r) => r.classList.remove('over')); tr.classList.add('over'); };
    tr.ondrop = async (e) => {
      e.preventDefault();
      if (!dragRow || dragRow === tr) return;
      const rows = $$('#tc tbody tr'), from = rows.indexOf(dragRow), to = rows.indexOf(tr);
      tr.parentNode.insertBefore(dragRow, from < to ? tr.nextSibling : tr);
      const ids = $$('#tc tbody tr').map((r) => r.dataset.c);
      const res = await Promise.all(ids.map((id, i) => sb.from('categories').update({ sort_order: i + 1 }).eq('id', id)));
      if (res.some((r) => r.error)) { toast('Pořadí se nepodařilo uložit.', true); return reload(); }
      const r = await sb.from('categories').select('*').eq('active', true).order('sort_order');
      state.cats = r.data || state.cats;
      toast('Pořadí kategorií uloženo.');
    };
  });
  $$('#tc .addsolver').forEach((sel) => (sel.onchange = async () => {
    if (!sel.value) return;
    const { error } = await sb.from('category_solvers').insert({ category_id: sel.closest('tr').dataset.c, user_id: sel.value, kind: sel.closest('tr').querySelector('.addkind').value });
    if (error) return toast(error.message, true);
    toast('Řešitel přidán.'); reload();
  }));
  $$('#tc [data-kind]').forEach((b) => (b.onclick = async () => {
    const next = b.classList.contains('backup') ? 'primary' : 'backup', cid = b.closest('tr').dataset.c;
    if (next === 'backup' && mainCount(cid) <= 1) return toast('Kategorie musí mít alespoň jednoho MAIN. Nejdřív nastavte jiného řešitele jako MAIN.', true);
    const { error } = await sb.from('category_solvers').update({ kind: next }).eq('category_id', b.closest('tr').dataset.c).eq('user_id', b.dataset.kind);
    if (error) return toast(error.message, true);
    toast(next === 'backup' ? 'Nastaveno: BACKUP.' : 'Nastaveno: MAIN.'); reload();
  }));
  $$('#tc [data-rm]').forEach((b) => (b.onclick = async () => {
    const cid0 = b.closest('tr').dataset.c, was = (cs.data || []).find((x) => x.category_id === cid0 && x.user_id === b.dataset.rm), promote = was?.kind === 'primary' && mainCount(cid0) <= 1 && solversOf(cid0).length > 1;
    const { error } = await sb.from('category_solvers').delete().eq('category_id', b.closest('tr').dataset.c).eq('user_id', b.dataset.rm);
    if (error) return toast(error.message, true);
    toast(promote ? 'Řešitel odebrán. BACKUP řešitelé se stali MAIN.' : solversOf(cid0).length <= 1 ? 'Řešitel odebrán. Tickety kategorie padají na administrátory.' : 'Řešitel odebrán.'); reload();
  }));
  $('#aadd').onclick = async () => {
    const email = $('#ae').value.trim().toLowerCase(), full_name = $('#an').value.trim();
    if (!email || !full_name) { $('#am').textContent = 'Vyplňte e-mail a jméno.'; return; }
    const { error } = await sb.from('allowed_users').insert({ email, full_name, role: $('#ar').value, default_group_id: $('#ag').value || null });
    if (error) { $('#am').textContent = error.message; return; }
    toast('Uživatel přidán, může se zaregistrovat přes „První přihlášení“.');
    renderAdmin();
  };
  $('#cadd').onclick = async () => {
    const name = $('#cn').value.trim();
    if (!name) { $('#cm').textContent = 'Vyplňte název kategorie.'; return; }
    if ((c.data || []).some((x) => x.name.toLowerCase() === name.toLowerCase())) { $('#cm').textContent = 'Kategorie s tímto názvem už existuje.'; return; }
    const prefix = $('#cp').value.trim().toUpperCase();
    if (!/^[A-Z]{1,3}$/.test(prefix)) { $('#cm').textContent = 'Písmeno ID: 1–3 velká písmena (A–Z).'; return; }
    const sort_order = Math.max(0, ...(c.data || []).map((x) => x.sort_order || 0)) + 1;
    const { data: created, error } = await sb.from('categories').insert({ name, prefix, sort_order, default_group_id: $('#cg').value || null, active: true }).select('id').single();
    if (error) { $('#cm').textContent = error.message; return; }
    if ($('#ca').value) await sb.from('category_solvers').insert({ category_id: created.id, user_id: $('#ca').value });
    const r = await sb.from('categories').select('*').eq('active', true).order('sort_order');
    state.cats = r.data || state.cats;
    toast('Kategorie přidána.');
    renderAdmin();
  };
}
