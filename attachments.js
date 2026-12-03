/* MIRO – přílohy: příprava a nahrání souborů, galerie s jedním náhledem a přibližováním. */
import { BUCKET, MAX_FILE_BYTES } from './config.js';
import { sb, state } from './state.js';
import { $, $$, esc, toast } from './util.js';

/* ---------- příprava a nahrání ---------- */
const safeName = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_');

/** Větší obrázky zmenší (max 1800 px, JPEG), ostatní soubory nechá být. */
async function prepare(f) {
  if (!f.type.startsWith('image/') || f.type === 'image/gif' || f.size < 400 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return new File([blob], (f.name || 'screenshot').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return f; }
}

export async function addFiles(list, files) {
  for (const f0 of files) {
    const f = await prepare(f0);
    if (f.size > MAX_FILE_BYTES) { toast(`Soubor „${f.name}“ je větší než 5 MB.`, true); continue; }
    list.push(f);
  }
}

export async function uploadFiles(ticketId, commentId, files) {
  let failed = 0;
  for (const f of files) {
    const path = `${ticketId}/${crypto.randomUUID()}-${safeName(f.name || 'soubor')}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream' });
    if (up.error) { failed++; toast(`Nahrání „${f.name}“ selhalo: ${up.error.message}`, true); continue; }
    const { error } = await sb.from('ticket_attachments').insert({
      ticket_id: ticketId, comment_id: commentId, storage_path: path, filename: f.name || 'soubor',
      size_bytes: f.size, mime_type: f.type, uploaded_by: state.me.id,
    });
    if (error) { failed++; toast(error.message, true); }
  }
  return failed;
}

/** Seznam vybraných souborů před odesláním (s možností odebrat). */
export function renderChips(el, list) {
  el.innerHTML = list.map((f, i) => `<span class="chip">${f.type.startsWith('image/') ? `<img src="${URL.createObjectURL(f)}" alt="">` : ''}${esc(f.name)} <small>${Math.round(f.size / 1024)} kB</small><button type="button" data-i="${i}" aria-label="Odebrat přílohu ${esc(f.name)}">×</button></span>`).join('');
  $$('button', el).forEach((b) => (b.onclick = () => { list.splice(+b.dataset.i, 1); renderChips(el, list); }));
}

/* ---------- podepsané URL ---------- */
const urlCache = new Map();
async function signedUrls(atts) {
  const need = atts.map((a) => a.storage_path).filter((p) => !urlCache.has(p));
  if (need.length) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls([...new Set(need)], 3600);
    (data || []).forEach((x) => x.signedUrl && urlCache.set(x.path, x.signedUrl));
  }
  return (a) => urlCache.get(a.storage_path);
}

/* ---------- náhled jedné přílohy ---------- */
const kindOf = (a) => (/^image\//.test(a.mime_type || '') ? 'img' : a.mime_type === 'application/pdf' ? 'pdf' : 'file');
const extOf = (a) => ({ img: 'IMG', pdf: 'PDF' }[kindOf(a)] || (a.filename.split('.').pop() || 'SOUBOR').toUpperCase().slice(0, 4));
const sizeOf = (a) => Math.round((a.size_bytes || 0) / 1024) + ' kB';

function previewHtml(a, url) {
  if (!url) return '<div class="gal-file"><small>Načítám…</small></div>';
  const k = kindOf(a);
  if (k === 'img') return `<img src="${url}" alt="${esc(a.filename)}">`;
  if (k === 'pdf') return `<iframe src="${url}" title="${esc(a.filename)}"></iframe>`;
  return `<div class="gal-file"><b>${esc(extOf(a))}</b><span>${esc(a.filename)}</span><a href="${url}" target="_blank" rel="noopener">Stáhnout / otevřít</a></div>`;
}

/* ---------- galerie: jeden náhled s přibližováním (klik / +, −) ---------- */
const ZOOMS = [1, 2, 3.5];

/** Vykreslí galerii do `root`: náhled, šipky při více přílohách, ovládání zoomu, miniatury. */
export async function mountGallery(root, atts) {
  let i = 0, zi = 0;
  const urlOf = await signedUrls(atts);
  const draw = () => {
    const a = atts[i], multi = atts.length > 1, isImg = kindOf(a) === 'img';
    root.innerHTML = `<div class="gal-wrap"><div class="gal-stage ${isImg ? 'zoomable' : ''}" data-stage></div>
      ${multi ? '<button class="gal-nav prev" data-act="prev" aria-label="Předchozí příloha">‹</button><button class="gal-nav next" data-act="next" aria-label="Další příloha">›</button>' : ''}
      ${isImg ? '<div class="gal-zoom"><button data-act="out" aria-label="Oddálit">−</button><button data-act="in" aria-label="Přiblížit">+</button></div>' : ''}
      </div><div class="gal-meta"><span><a href="${urlOf(a) || '#'}" target="_blank" rel="noopener">${esc(a.filename)}</a> <small>· ${sizeOf(a)}</small></span><small>${i + 1} / ${atts.length}</small></div>
      <div class="gal-thumbs">${atts.map((x, n) => `<button data-i="${n}" class="${n === i ? 'on' : ''}"><b>${esc(extOf(x))}</b>${esc(x.filename)}</button>`).join('')}</div>`;
    const stage = $('[data-stage]', root);
    stage.innerHTML = previewHtml(a, urlOf(a));
    const img = $('img', stage);
    const apply = () => { if (img) { img.style.transform = `scale(${ZOOMS[zi]})`; stage.classList.toggle('zoomed', zi > 0); } };
    if (img) {
      stage.onclick = () => { zi = (zi + 1) % ZOOMS.length; apply(); };
      stage.onmousemove = (e) => {   // při přiblížení se obrázek posouvá s myší
        if (!zi) return;
        const r = stage.getBoundingClientRect();
        img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
      };
    }
    $$('[data-act]', root).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const act = b.dataset.act;
      if (act === 'in') { zi = Math.min(zi + 1, ZOOMS.length - 1); return apply(); }
      if (act === 'out') { zi = Math.max(zi - 1, 0); return apply(); }
      i = (i + (act === 'next' ? 1 : -1) + atts.length) % atts.length; zi = 0; draw();
    }));
    $$('.gal-thumbs button', root).forEach((b) => (b.onclick = () => { i = +b.dataset.i; zi = 0; draw(); }));
  };
  draw();
}

/** Příloha u komentáře: otevře se v novém panelu prohlížeče. */
export async function openAttachment(a) {
  const urlOf = await signedUrls([a]);
  const u = urlOf(a);
  if (u) window.open(u, '_blank', 'noopener'); else toast('Přílohu se nepodařilo otevřít.', true);
}
