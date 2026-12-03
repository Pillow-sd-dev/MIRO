/* MIRO – přílohy: příprava a nahrání souborů, galerie s náhledem a lightbox. */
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

/* ---------- galerie (náhled + šipky + miniatury + lightbox) ---------- */
function galleryShell(atts, i, big) {
  const multi = atts.length > 1;
  return `<div class="gal-stage" data-stage></div>
    ${multi ? '<button class="gal-nav prev" data-act="prev" aria-label="Předchozí příloha">‹</button><button class="gal-nav next" data-act="next" aria-label="Další příloha">›</button>' : ''}
    ${big ? '' : '<button class="gal-zoom" data-act="zoom" aria-label="Zvětšit náhled">⤢ Zvětšit</button>'}`;
}

/** Vykreslí galerii do `root` (ticket → sloupec Přílohy). */
export async function mountGallery(root, atts) {
  let i = 0;
  const urlOf = await signedUrls(atts);
  const draw = () => {
    const a = atts[i];
    root.innerHTML = `<div style="position:relative">${galleryShell(atts, i, false)}</div>
      <div class="gal-meta"><span><a href="${urlOf(a) || '#'}" target="_blank" rel="noopener">${esc(a.filename)}</a> <small>· ${sizeOf(a)}</small></span><small>${i + 1} / ${atts.length}</small></div>
      <div class="gal-thumbs">${atts.map((x, n) => `<button data-i="${n}" class="${n === i ? 'on' : ''}"><b>${esc(extOf(x))}</b>${esc(x.filename)}</button>`).join('')}</div>`;
    $('[data-stage]', root).innerHTML = previewHtml(a, urlOf(a));
    $$('[data-act]', root).forEach((b) => (b.onclick = () => {
      if (b.dataset.act === 'zoom') return openLightbox(atts, i, (n) => { i = n; draw(); });
      i = (i + (b.dataset.act === 'next' ? 1 : -1) + atts.length) % atts.length; draw();
    }));
    $$('.gal-thumbs button', root).forEach((b) => (b.onclick = () => { i = +b.dataset.i; draw(); }));
  };
  draw();
}

/** Celoobrazovkový náhled s listováním (šipky, Esc). */
export async function openLightbox(atts, start = 0, onChange = () => {}) {
  let i = start;
  const urlOf = await signedUrls(atts);
  const box = document.createElement('div');
  box.className = 'lightbox';
  document.body.appendChild(box);
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const step = (d) => { i = (i + d + atts.length) % atts.length; onChange(i); draw(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (atts.length > 1 && e.key === 'ArrowRight') step(1);
    else if (atts.length > 1 && e.key === 'ArrowLeft') step(-1);
  };
  document.addEventListener('keydown', onKey);
  box.onclick = (e) => { if (e.target === box) close(); };
  function draw() {
    const a = atts[i];
    box.innerHTML = `<div class="in"><div class="bar"><span><b>${esc(a.filename)}</b> <span class="mut">· ${sizeOf(a)} · ${i + 1} / ${atts.length}</span></span><button aria-label="Zavřít" data-act="close">✕</button></div>
      <div style="position:relative">${galleryShell(atts, i, true)}</div>
      <div class="gal-thumbs" style="margin-top:12px">${atts.map((x, n) => `<button data-i="${n}" class="${n === i ? 'on' : ''}" style="color:#fff"><b>${esc(extOf(x))}</b>${esc(x.filename)}</button>`).join('')}</div></div>`;
    $('[data-stage]', box).innerHTML = previewHtml(a, urlOf(a));
    $('[data-act=close]', box).onclick = close;
    $$('.gal-nav', box).forEach((b) => (b.onclick = () => step(b.dataset.act === 'next' ? 1 : -1)));
    $$('.gal-thumbs button', box).forEach((b) => (b.onclick = () => { i = +b.dataset.i; onChange(i); draw(); }));
  }
  draw();
}
