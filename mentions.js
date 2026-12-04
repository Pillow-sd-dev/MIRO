/* MIRO – výběr @přezdívky v komentáři: po napsání „@“ nabídne uživatele podle začátku přezdívky nebo jména. */
import { $, esc } from './util.js?v=12';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Označení v textu: @Přezdívka, končí mezerou/interpunkcí. */
export const MENTION_RE = /@([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)/gu;

/** Uživatel odpovídá, když dotaz začíná přezdívkou nebo kterýmkoli slovem jména (bez diakritiky). */
const matches = (p, q) => !q || [p.nickname, ...String(p.full_name).split(/\s+/)].some((w) => norm(w).startsWith(q));

/** Připojí výběr k textarea; `candidates()` vrací aktuálně označitelné uživatele. */
export function attachMentions(ta, candidates) {
  let box = null, items = [], idx = 0, from = -1;
  const close = () => { box?.remove(); box = null; };
  const insert = (p) => {
    const pos = ta.selectionStart;
    ta.value = ta.value.slice(0, from) + '@' + p.nickname + ' ' + ta.value.slice(pos);
    ta.selectionStart = ta.selectionEnd = from + p.nickname.length + 2;
    close(); ta.focus();
  };
  const draw = () => {
    box.innerHTML = items.map((p, i) => `<button type="button" data-i="${i}" class="${i === idx ? 'on' : ''}"><span>@${esc(p.nickname)}</span><small>${esc(p.full_name)}</small></button>`).join('');
    box.querySelectorAll('button').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); insert(items[+b.dataset.i]); }));
  };
  const update = () => {
    const before = ta.value.slice(0, ta.selectionStart), m = before.match(/(^|[\s(])@([^\s@]*)$/);
    if (!m) return close();
    const q = norm(m[2]);
    from = ta.selectionStart - m[2].length - 1;
    items = candidates().filter((p) => matches(p, q)).slice(0, 8);
    if (!items.length) return close();
    idx = 0;
    if (!box) { box = document.createElement('div'); box.className = 'mpick'; ta.parentElement.appendChild(box); }
    box.style.left = ta.offsetLeft + 'px'; box.style.top = ta.offsetTop + ta.offsetHeight + 4 + 'px';
    draw();
  };
  ta.addEventListener('input', update);
  ta.addEventListener('click', update);
  ta.addEventListener('blur', () => setTimeout(close, 120));
  ta.addEventListener('keydown', (e) => {
    if (!box) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(items[idx]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
}
