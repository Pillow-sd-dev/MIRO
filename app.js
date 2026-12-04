/* MIRO – vstupní bod: start aplikace, hlavička, navigace, schránka (paste). */
import { ROLE } from './config.js?v=12';
import { sb, state, go, registerRoutes, isStaff } from './state.js?v=12';
import { $, $$, esc, initials, logoHtml } from './util.js?v=12';
import { initTheme, mountThemeToggle } from './theme.js?v=12';
import { showLogin, showRecovery } from './auth.js?v=12';
import { bellHtml, mountBell, loadNotifs, subscribe, unsubscribe } from './notifications.js?v=12';
import { renderTickets, loadTickets, loadDetail, pasteIntoComment, commentBoxFocused } from './tickets.js?v=12';
import { renderNew, hasNewForm, pasteIntoNew } from './newticket.js?v=12';
import { renderReport } from './reports.js?v=12';
import { renderAdmin } from './admin.js?v=12';
import { openProfile } from './profile.js?v=12';

registerRoutes({ tickets: renderTickets, new: renderNew, report: renderReport, admin: renderAdmin });

function navItems() {
  const items = [['tickets', 'Tickety'], ['new', '+ Nový ticket']];
  if (isStaff()) items.push(['report', 'Reporty']);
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

export async function boot() {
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
  go('tickets');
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
sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') showRecovery(boot); });
if (/type=recovery/.test(location.hash)) showRecovery(boot); else boot();
