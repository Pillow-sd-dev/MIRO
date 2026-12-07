/* MIRO – upozornění v aplikaci (zvonek) + realtime odběry. */
import { sb, state, go } from './state.js?v=19';
import { $, esc, fmt, debounce, toast, ICON } from './util.js?v=19';

let notifs = [];

export const bellHtml = () => `<div class="bellwrap"><button id="bell" class="iconbtn" aria-label="Upozornění">${ICON.bell}<span id="badge" class="badge" hidden></span></button><div id="npanel" class="npanel" hidden></div></div>`;

export function mountBell() {
  $('#bell').onclick = (e) => { e.stopPropagation(); const p = $('#npanel'); p.hidden = !p.hidden; if (!p.hidden) draw(); };
  document.addEventListener('click', (e) => { const p = $('#npanel'); if (p && !p.contains(e.target)) p.hidden = true; });
}

export async function loadNotifs() {
  const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(30);
  notifs = data || [];
  const n = notifs.filter((x) => !x.read_at).length, b = $('#badge');
  if (b) { b.hidden = !n; b.textContent = n; }
  if ($('#npanel') && !$('#npanel').hidden) draw();
}

function draw() {
  const p = $('#npanel');
  const readAll = notifs.some((n) => !n.read_at) ? '<div class="n" id="readall"><small>Označit vše jako přečtené</small></div>' : '';
  p.innerHTML = readAll + (notifs.length
    ? notifs.map((n) => `<div class="n ${n.read_at ? '' : 'un'}" data-id="${n.id}" data-t="${n.ticket_id || ''}">${esc(n.message)}<br><small>${fmt(n.created_at)}</small></div>`).join('')
    : '<div class="n"><small>Žádná upozornění</small></div>');
  const ra = $('#readall');
  if (ra) ra.onclick = async (e) => { e.stopPropagation(); await sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); loadNotifs(); };
  p.querySelectorAll('.n[data-id]').forEach((el) => (el.onclick = async () => {
    await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', el.dataset.id);
    p.hidden = true;
    if (el.dataset.t) { state.selId = el.dataset.t; go('tickets'); }
    loadNotifs();
  }));
}

/** Realtime: nová upozornění + změny ticketů a komentářů; `hooks` dodává modul ticketů. */
export function subscribe(hooks) {
  const refresh = debounce(() => state.view === 'tickets' && hooks.reloadList(), 400);
  state.channels.push(sb.channel('n-' + state.me.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + state.me.id },
      (p) => { toast(p.new.message); loadNotifs(); }).subscribe());
  state.channels.push(sb.channel('t-' + state.me.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, (p) => {
      refresh();
      const id = p.new?.id || p.old?.id;
      if (state.view === 'tickets' && id === state.selId) hooks.reloadDetail();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_comments' },
      (p) => { if (state.view === 'tickets' && p.new.ticket_id === state.selId) hooks.reloadDetail(); })
    .subscribe());
}
export function unsubscribe() { state.channels.forEach((c) => sb.removeChannel(c)); state.channels = []; }
