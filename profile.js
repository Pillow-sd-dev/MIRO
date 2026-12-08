/* MIRO – okno „Můj profil“: přezdívka (pro @označení a e-maily) a pohlaví (tvar sloves v e-mailech). */
import { sb, state } from './state.js?v=44';
import { $, esc, toast } from './util.js?v=44';

export function openProfile() {
  const me = state.me;
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-label="Můj profil"><h2>Můj profil</h2>
    <div class="field"><div class="lbl">Jméno</div><div class="ctl">${esc(me.full_name)}</div></div>
    <div class="field"><div class="lbl">Přezdívka <small class="mut">– pro @označení, musí být jedinečná</small></div>
      <div class="ctl"><input id="pn" value="${esc(me.nickname)}" maxlength="24"></div></div>
    <div class="field" style="margin:0"><div class="lbl">Pohlaví <small class="mut">– jen pro e-maily („komentoval / komentovala“)</small></div>
      <div class="seg" id="pg"><button type="button" data-g="m" class="${me.gender === 'm' ? 'on' : ''}">Muž</button><button type="button" data-g="f" class="${me.gender === 'f' ? 'on' : ''}">Žena</button></div></div>
    <div id="pm" class="msg"></div>
    <div class="bar"><button class="btn" id="pc" type="button">Zrušit</button><button class="btn btn-primary" id="ps" type="button">Uložit</button></div></div>`;
  document.body.appendChild(bg);
  let g = me.gender;
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#pc').onclick = close;
  document.querySelectorAll('#pg button').forEach((b) => (b.onclick = () => { g = b.dataset.g; document.querySelectorAll('#pg button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#ps').onclick = async () => {
    const nick = $('#pn').value.trim();
    const { error } = await sb.rpc('update_my_profile', { p_nick: nick, p_gender: g });
    if (error) { $('#pm').textContent = error.message; return; }
    me.nickname = nick; me.gender = g;
    const p = state.profiles.find((x) => x.id === me.id);
    if (p) { p.nickname = nick; p.gender = g; }
    toast('Profil uložen.'); close();
  };
}
