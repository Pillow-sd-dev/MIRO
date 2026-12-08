/* MIRO – vstupní bod: start aplikace, hlavička, navigace, schránka (paste). */
import { ROLE, SUPABASE_URL } from './config.js?v=31';
import { sb, state, go, registerRoutes, isStaff } from './state.js?v=31';
import { $, $$, esc, initials, logoHtml } from './util.js?v=31';
import { initTheme, applyTheme, mountThemeToggle } from './theme.js?v=31';
import { showLogin, showRecovery } from './auth.js?v=31';
import { bellHtml, mountBell, loadNotifs, subscribe, unsubscribe } from './notifications.js?v=31';
import { renderTickets, loadTickets, loadDetail, pasteIntoComment, commentBoxFocused } from './tickets.js?v=31';
import { renderNew, hasNewForm, pasteIntoNew } from './newticket.js?v=31';
import { renderReport } from './reports.js?v=31';
import { renderAdmin } from './admin.js?v=31';
import { openProfile } from './profile.js?v=31';
import { renderOoo } from './ooo.js?v=31';

registerRoutes({ tickets: renderTickets, new: renderNew, report: renderReport, admin: renderAdmin, ooo: renderOoo });

function navItems() {
  const items = [['tickets', 'Tickety'], ['new', '+ Nový ticket']];
  if (isStaff()) items.push(['report', 'Reporty'], ['ooo', 'OoO']);
  if (state.me.role === 'admin') items.push(['admin', 'Správa']);
  return items;
}

function shell() {
  const me = state.me;
  $('#app').innerHTML = `<header class="top"><span id="home">${logoHtml()}</span>
    <nav class="nav" id="nav">${navItems().map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</nav><div class="spacer"></div>
    ${bellHtml()}
    <div class="user clickable" id="me" title="Můj profil (přezdívka, pohlaví)"><span class="avatar">${esc(initials(me.full_name))}</span><div>${esc(me.full_name)}<small class="mut">${ROLE[me.role]} · @${esc(me.nickname)}</small></div></div>
    <button class="btn btn-ghost" id="out">Odhlásit</button>
    <div class="theme" id="tt" role="button" tabindex="0"></div></header><main id="main"></main>`;
  $$('#nav button').forEach((b) => (b.onclick = () => { if (b.dataset.v === 'tickets') state.selId = null; go(b.dataset.v); }));
  $('#home').onclick = () => { state.selId = null; go('tickets'); };
  $('#out').onclick = async () => { unsubscribe(); await sb.auth.signOut(); state.me = null; showLogin('in', '', boot); };
  $('#me').onclick = openProfile;
  mountThemeToggle($('#tt'));
  mountBell();
}

/** Vložení do SOVA: ?sova=<token>&embed=1&view=new|tickets|ooo&theme=dark|light. Token se z adresy hned odstraní. */
const URL_PARAMS = new URLSearchParams(location.search);
const EMBED = URL_PARAMS.get('embed') === '1', VIEW = { new: 'new', tickets: 'tickets', ooo: 'ooo' }[URL_PARAMS.get('view')];
if (EMBED) document.body.classList.add('embed');
let sovaToken = URL_PARAMS.get('sova');
if (sovaToken) { URL_PARAMS.delete('sova'); history.replaceState(null, '', location.pathname + (URL_PARAMS.size ? '?' + URL_PARAMS : '')); }

async function sovaLogin(token) {
  const r = await fetch(SUPABASE_URL + '/functions/v1/sova-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token_hash) return j.error || 'Přihlášení ze SOVA se nepodařilo.';
  await sb.auth.signOut({ scope: 'local' });
  const { error } = await sb.auth.verifyOtp({ token_hash: j.token_hash, type: 'magiclink' });
  return error ? error.message : '';
}

export async function boot() {
  if (sovaToken) {
    const t = sovaToken; sovaToken = null;
    const err = await sovaLogin(t);
    if (err) return showLogin('in', 'Přihlášení ze SOVA selhalo: ' + err, boot);
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin('in', '', boot);
  const { data: p, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) return showLogin('in', 'Chyba načtení profilu: ' + error.message, boot);
  if (!p || !p.active) { await sb.auth.signOut(); return showLogin('in', 'Účet nemá povolený přístup.', boot); }
  state.me = p;
  const [c, pr] = await Promise.all([
    sb.from('categories').select('*').eq('active', true).order('sort_order'),
    sb.from('profiles').select('id,email,full_name,role,active,nickname,gender').order('full_name'),
  ]);
  state.cats = c.data || []; state.profiles = pr.data || [];
  const deep = new URLSearchParams(location.search).get('t');   // odkaz z e-mailu: ?t=<id ticketu>
  if (deep) { state.selId = deep; state.filters.status = 'all'; history.replaceState(null, '', location.pathname); }
  shell();
  go(VIEW === 'ooo' && !isStaff() ? 'tickets' : (VIEW || 'tickets'));
  loadNotifs();
  subscribe({ reloadList: loadTickets, reloadDetail: loadDetail });
}

/* Vložení screenshotu přes Ctrl+V: do formuláře nového ticketu nebo do komentáře. */
document.addEventListener('paste', async (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length) return;
  if (state.view === 'new' && hasNewForm()) { e.preventDefault(); pasteIntoNew(files); }
  else if (state.view === 'tickets' && commentBoxFocused()) { e.preventDefault(); pasteIntoComment(files); }
});

/* Start */
initTheme();
if (['dark', 'light'].includes(URL_PARAMS.get('theme'))) applyTheme(URL_PARAMS.get('theme'));
sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') showRecovery(boot); });
if (/type=recovery/.test(location.hash)) showRecovery(boot); else boot();
