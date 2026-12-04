/* MIRO – přepínání tmavého / světlého režimu (výchozí: tmavý). */
import { ICON } from './util.js?v=14';

const KEY = 'miro-theme';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, v); } catch { /* soukromý režim apod. */ } };

export const currentTheme = () => document.documentElement.dataset.theme || 'dark';
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  write(theme);
  document.querySelectorAll('.theme').forEach(paintToggle);
}
export const initTheme = () => applyTheme(read() === 'light' ? 'light' : 'dark');

function paintToggle(el) {
  const light = currentTheme() === 'light';
  el.setAttribute('aria-label', light ? 'Přepnout na tmavý režim' : 'Přepnout na světlý režim');
  el.innerHTML = `<span class="${light ? 'on' : ''}">${ICON.sun}</span><span class="${light ? '' : 'on'}">${ICON.moon}</span>`;
}
export function mountThemeToggle(el) {
  el.onclick = () => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  paintToggle(el);
}
