/* MIRO – přihlášení, první přihlášení (jen povolené e-maily) a obnova hesla. */
import { sb } from './state.js?v=34';
import { $, esc, logoHtml } from './util.js?v=34';
import { mountThemeToggle } from './theme.js?v=34';

const app = () => document.getElementById('app');

export function showLogin(mode = 'in', note = '', onDone) {
  const up = mode === 'up';
  app().innerHTML = `<div class="login"><div class="panel">
    ${logoHtml()}
    <div class="tabs"><button data-m="in" class="${up ? '' : 'on'}">Přihlášení</button><button data-m="up" class="${up ? 'on' : ''}">První přihlášení</button></div>
    <form id="lf">
      <div class="field"><div class="lbl">E-mail</div><input class="ctl" id="le" type="email" required autocomplete="username"></div>
      <div class="field"><div class="lbl">${up ? 'Zvolte heslo (min. 8 znaků)' : 'Heslo'}</div><input class="ctl" id="lp" type="password" required minlength="${up ? 8 : 1}" autocomplete="${up ? 'new-password' : 'current-password'}"></div>
      <button class="btn btn-primary" style="width:100%">${up ? 'Vytvořit heslo a přihlásit' : 'Přihlásit'}</button>
      <div id="lm" class="msg ${note ? 'ok' : ''}">${esc(note)}</div>
    </form>
    ${up ? '<p><small>Funguje jen pro e-maily, které správce povolil.</small></p>' : '<p><button class="btn btn-ghost" id="forgot" type="button">Zapomenuté heslo</button></p>'}
    <div class="theme" id="lt" role="button" tabindex="0" style="width:fit-content;margin-top:8px"></div>
  </div></div>`;
  mountThemeToggle($('#lt'));
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showLogin(b.dataset.m, '', onDone)));
  const msg = (t, ok) => { const m = $('#lm'); m.textContent = t; m.className = 'msg' + (ok ? ' ok' : ''); };

  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#le').value.trim().toLowerCase(), password = $('#lp').value;
    const btn = $('#lf .btn-primary'); btn.disabled = true;
    if (!up) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      btn.disabled = false;
      return error ? msg('Nesprávný e-mail nebo heslo.') : onDone();
    }
    const { data, error } = await sb.auth.signUp({ email, password });
    btn.disabled = false;
    if (error) return msg(/Database error|povolen/i.test(error.message) ? 'Tento e-mail nemá povolený přístup. Kontaktujte správce.' : error.message);
    if (data.user?.identities?.length === 0) return msg('Tento e-mail už je registrovaný, použijte Přihlášení.');
    if (!data.session) return msg('Zkontrolujte e-mail a potvrďte registraci.', true);
    onDone();
  };
  const forgot = $('#forgot');
  if (forgot) forgot.onclick = async () => {
    const email = $('#le').value.trim().toLowerCase();
    if (!email) return msg('Nejdřív vyplňte e-mail.');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
    msg(error ? error.message : 'Pokud e-mail existuje, poslali jsme odkaz pro obnovení hesla.', !error);
  };
}

export function showRecovery(onDone) {
  app().innerHTML = `<div class="login"><div class="panel">${logoHtml()}<h2 style="margin-bottom:16px">Nové heslo</h2><form id="rf">
    <div class="field"><div class="lbl">Nové heslo (min. 8 znaků)</div><input class="ctl" id="rp" type="password" minlength="8" required autocomplete="new-password"></div>
    <button class="btn btn-primary" style="width:100%">Uložit heslo</button><div id="rm" class="msg"></div></form></div></div>`;
  $('#rf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('#rp').value });
    if (error) { $('#rm').textContent = error.message; return; }
    history.replaceState(null, '', location.pathname);
    onDone();
  };
}
