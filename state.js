/* MIRO – sdílený stav aplikace a jednoduchý router. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, STAFF_ROLES } from './config.js?v=42';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

export const state = {
  me: null,            // přihlášený profil
  cats: [],            // aktivní kategorie
  profiles: [],        // všichni uživatelé
  view: 'tickets',
  selId: null,         // vybraný ticket
  filters: { q: '', status: 'active', cat: '', prefix: '', scope: 'all' },
  report: null,
  channels: [],
};

export const isStaff = () => !!state.me && STAFF_ROLES.includes(state.me.role);
export const staffList = () => state.profiles.filter((p) => STAFF_ROLES.includes(p.role) && p.active);

/* Router: pohledy se registrují v app.js, ostatní moduly volají jen go(). */
const routes = {};
export const registerRoutes = (r) => Object.assign(routes, r);
export function go(view) {
  state.view = view;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
  routes[view]();
}
