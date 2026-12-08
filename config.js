/* ==========================================================================
   MIRO – konfigurace
   Tento soubor je jediné místo, které se upravuje při změně formulářů.
   POVINNOST POLE: u pole změň  required: true  ↔  required: false.
   ========================================================================== */

export const SUPABASE_URL = 'https://kyifofbhtehjkhmxgszd.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_291yk2RDgzuTC9842J6R7w_UBvnw6Jh'; // veřejný klíč, data chrání RLS
export const BUCKET = 'ticket-attachments';
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const STATUS = { new: 'Nezahájeno', in_progress: 'Probíhá', done: 'Dokončeno', cancelled: 'Zrušeno' };
/** Způsob uzavření ticketu (u stavu Dokončeno). */
export const RESOLUTION = { solved: 'Vyřešeno', handed_over: 'Zadáno k dořešení', invalid: 'Neoprávněné' };
/** Text stavu pro zobrazení: u dokončeného ticketu způsob uzavření. */
export const statusText = (t) => (t.status === 'done' ? RESOLUTION[t.resolution] || STATUS.done : STATUS[t.status]);
export const statusClass = (t) => (t.status === 'done' ? `done ${t.resolution || 'solved'}` : t.status);
export const ROLE = { requester: 'Zadavatel', solver: 'Řešitel', lead: 'Vedoucí skupiny', admin: 'Administrátor' };
export const STAFF_ROLES = ['solver', 'lead', 'admin'];

/* --------------------------------------------------------------------------
   Formuláře podle kategorie (klíč = přesný název kategorie v databázi).

   Pole:  key        technický klíč (ukládá se do tickets.fields)
          label      popisek
          type       text | textarea | date | date-from | select
                     (date-from = datum + volba „Od počátku“)
          required   true / false  ← povinnost
          half       true = pole na půl šířky
          inDesc     true = v detailu ticketu se zobrazí pod popisem (ne v tabulce vpravo)
          hint       šedé vysvětlení pod polem
          options    seznam voleb (jen pro select)
          column     'description' | 'place' = uloží se do sloupce ticketu
                     (kvůli hledání a reportům), jinak do tickets.fields
   title(v)  vrací část názvu za názvem kategorie; v = hodnoty formuláře.
   fullTitle true = title(v) je celý název ticketu (bez názvu kategorie).
   Přílohy jsou u všech kategorií nepovinné.
   -------------------------------------------------------------------------- */

const ID_HINT = 'ID smlouvy / kalkulace / klienta / vozidla…';
const ENV = ['PROD', 'TEST', 'TEST2'];

const CHYBA_NAZEV = { key: 'name', label: 'Název chyby', type: 'text', required: true, placeholder: 'Krátký název (max. 60 znaků)', maxlength: 60 };

const POPIS = (required = true) => ({
  key: 'description', column: 'description', label: 'Popis', type: 'textarea', rows: 6, required,
  placeholder: 'Popište problém: co se stalo, co má být opraveno…',
});
const ID_SMLOUVY = { key: 'contract_id', label: 'ID smlouvy', type: 'text', required: true, placeholder: 'např. 7700123' };
const K_DATU = (label = 'Změnit k datu', type = 'date') => ({ key: 'valid_from', label, type, required: true });

/** Datum z formuláře: ISO → 1. 12. 2026; hodnota „od počátku“ zůstane textem. */
export const fmtVal = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? new Date(v + 'T00:00:00').toLocaleDateString('cs-CZ') : v || '');
const clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

export const FORMS = {
  'Rozdíl v ceně': {
    fields: [
      { key: 'id1', label: 'Identifikátor 1', type: 'text', required: true, half: true, hint: ID_HINT, placeholder: 'např. 4521873' },
      { key: 'note1', label: 'Poznámka', type: 'text', required: false, half: true, placeholder: 'např. Pillow Portál, partner, který má jinou cenu…' },
      { key: 'id2', label: 'Identifikátor 2', type: 'text', required: true, half: true, hint: ID_HINT, placeholder: 'např. 4521874' },
      { key: 'note2', label: 'Poznámka', type: 'text', required: false, half: true, placeholder: 'např. Pillow Portál, partner, který má jinou cenu…' },
      { key: 'calc_date', label: 'Datum výpočtu', type: 'date', required: true },
      POPIS(true),
    ],
    title: (v) => `${v.id1} · výpočet ${fmtVal(v.calc_date)}`,
  },
  'Oprava údajů vozidla': {
    fields: [
      ID_SMLOUVY, K_DATU('Změnit k datu', 'date-from'),
      { key: 'reason', label: 'Důvod změny', type: 'select', required: true, options: ['Nesprávně zjednáno', 'Vozidlo bylo změněno'] },
      POPIS(false),
    ],
    title: (v) => `${v.contract_id} · změna ${/^\d/.test(v.valid_from || '') ? 'k ' : ''}${fmtVal(v.valid_from)}`,
  },
  'Oprava údajů klienta': {
    fields: [
      { ...ID_SMLOUVY, label: 'ID smlouvy nebo klienta' }, K_DATU('Změnit k datu', 'date-from'),
      { key: 'reason', label: 'Důvod změny', type: 'select', required: true, options: ['Nesprávně zjednáno', 'Změna u klienta'] },
      POPIS(false),
    ],
    title: (v) => `${v.contract_id} · změna ${/^\d/.test(v.valid_from || '') ? 'k ' : ''}${fmtVal(v.valid_from)}`,
  },
  'Sloučení stran': {
    fields: [
      { key: 'main_id', label: 'ID hlavní strany (zůstává)', type: 'text', required: true, half: true, placeholder: 'např. 100245' },
      { key: 'merged_id', label: 'ID sloučené strany', type: 'text', required: true, half: true, placeholder: 'např. 100872' },
      { key: 'reason', label: 'Důvod', type: 'textarea', rows: 3, required: false, placeholder: 'Proč se strany slučují…' },
      POPIS(true),
    ],
    title: (v) => `${v.main_id} ← ${v.merged_id}`,
  },
  'Změna majetek': {
    fields: [ID_SMLOUVY, K_DATU(), POPIS(true)],
    title: (v) => `${v.contract_id} · k ${fmtVal(v.valid_from)}`,
  },
  'Změna auta': {
    fields: [ID_SMLOUVY, K_DATU(), POPIS(true)],
    title: (v) => `${v.contract_id} · k ${fmtVal(v.valid_from)}`,
  },
  'Změna rizikovka': {
    fields: [ID_SMLOUVY, K_DATU(), POPIS(true)],
    title: (v) => `${v.contract_id} · k ${fmtVal(v.valid_from)}`,
  },
  'Chyba v Sirael': {
    fields: [
      CHYBA_NAZEV,
      POPIS(true),
      { key: 'error_text', label: 'Text chyby', type: 'textarea', rows: 4, required: true, inDesc: true, hint: 'Zkopírujte z „detail“ u chybové hlášky. V detailu ticketu se zobrazí pod popisem.', placeholder: 'Vložte text chyby…' },
      { key: 'env', label: 'Prostředí', type: 'select', required: true, options: ENV },
    ],
    title: (v) => `${v.env} · ${clip((v.name || v.error_text || v.description || '').replace(/\s+/g, ' '), 60)}`,
  },
  'Chyba v Portálu': {
    fields: [
      CHYBA_NAZEV,
      POPIS(true),
      { key: 'operator', label: 'Operátor', type: 'select', required: true, options: ['Klient', 'KS', 'Agent', 'Nepřihlášený'] },
      { key: 'env', label: 'Prostředí', type: 'select', required: true, options: ENV },
    ],
    title: (v) => `${v.operator} · ${v.env} · ${clip(v.name || '', 60)}`,
  },
  'Chyba v Aplikacii': {
    fields: [
      { key: 'name', label: 'Název chyby', type: 'text', required: true, placeholder: 'Krátký název (max. 60 znaků)', maxlength: 60 },
      POPIS(true),
      { key: 'platform', label: 'Platforma', type: 'select', required: true, options: ['Android', 'iOS', 'Android i iOS'] },
    ],
    title: (v) => `${v.platform} · ${clip(v.name || '', 60)}`,
  },
  'Jiné': {
    fullTitle: true, // Název z formuláře se stane celým názvem ticketu (bez názvu kategorie)
    fields: [
      { key: 'name', label: 'Název', type: 'text', required: true, placeholder: 'Stručný název problému' },
      POPIS(true),
      { key: 'place', column: 'place', label: 'Místo problému', type: 'text', required: true, placeholder: 'např. nSure, telefon, pobočka partnera' },
    ],
    title: (v) => clip(v.name || '', 80),
  },
};

/** Formulář pro neznámou kategorii (nová kategorie bez konfigurace). */
export const DEFAULT_FORM = {
  fields: [{ key: 'name', label: 'Název', type: 'text', required: true, placeholder: 'Stručný název problému', maxlength: 80 }, POPIS(true)],
  title: (v) => clip(v.name || '', 80),
};
export const formFor = (categoryName) => FORMS[categoryName] || DEFAULT_FORM;

/** Název ticketu: „Kategorie · shrnutí“. */
export function buildTitle(categoryName, values) {
  const tail = (formFor(categoryName).title(values) || '').replace(/(\s*·\s*){2,}/g, ' · ').replace(/^(\s*·\s*)+|(\s*·\s*)+$/g, '').trim();
  if (tail && !/undefined/.test(tail)) return formFor(categoryName).fullTitle ? tail : `${categoryName} · ${tail}`;
  return categoryName;
}
