/* MIRO – drobné pomocné funkce (bez závislosti na stavu aplikace). */

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const code = (t) => t.code;

/** Po akci, která může vytvořit e-mail (ticket, komentář, dokončení): vyzve odesílač fronty. Chyby se ignorují. */
export const kickEmails = async () => {
  try {
    const { sb } = await import('./state.js?v=31');
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    fetch('https://kyifofbhtehjkhmxgszd.supabase.co/functions/v1/send-emails', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: '{}' }).catch(() => {});
  } catch { /* e-maily počkají ve frontě */ }
};
export const ymd = (d) => d.toISOString().slice(0, 10);
export const initials = (name) => (name || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const fmt = (d) => d
  ? new Date(d).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—';

export function dur(ms) {
  if (ms == null || isNaN(ms)) return '—';
  const m = Math.round(ms / 60000);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  if (h < 48) return h + ' h ' + (m % 60) + ' min';
  return Math.floor(h / 24) + ' d ' + (h % 24) + ' h';
}

/** <option> seznam z dvojic [hodnota, popisek]. */
export const options = (pairs, selected) => pairs
  .map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');

export function toast(msg, isError = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (isError ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

/* Ikony (inline SVG, dědí barvu textu). */
const ico = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  bell: ico('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'),
  sun: ico('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: ico('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
};

/** Logo: MIRO (O = čtverec s fajfkou), světelná čára a popis. */
export const logoHtml = () => `<div class="logo" role="img" aria-label="MIRO – Management Incidentov Requestov a Opráv">
  <div class="word">MIR<svg aria-hidden="true" width="18" height="18" viewBox="0 0 26 26" fill="none"><rect x="2.6" y="2.6" width="20.8" height="20.8" rx="3.5" stroke="currentColor" stroke-width="5.2"/><polyline points="8,13.5 11.8,17.3 18.2,8.7" stroke="var(--acc)" stroke-width="3.6" stroke-linecap="square" stroke-linejoin="miter"/></svg></div>
  <div class="blade"></div>
  <div class="tagline">Management Incidentov Requestov a Opráv</div></div>`;
