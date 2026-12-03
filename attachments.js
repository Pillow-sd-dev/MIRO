/* MIRO – přílohy: příprava a nahrání souborů, galerie s jedním náhledem a přibližováním. */
import { BUCKET, MAX_FILE_BYTES } from './config.js?v=6';
import { sb, state } from './state.js?v=6';
import { $, $$, esc, toast } from './util.js?v=6';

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

/* PDF se kreslí přes pdf.js (jen stránky pod sebou, bez panelu miniatur a nástrojů),
   posuvník je náš vlastní. Když se knihovna nenačte, použije se vestavěný prohlížeč PDF. */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';
const MAX_PDF_PAGES = 40;
let pdfLib;
const loadPdfJs = () => (pdfLib ||= import(PDFJS + '/build/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = PDFJS + '/build/pdf.worker.min.mjs'; return m; }));
const pdfDocs = new Map();
let renderToken = 0;

async function renderPdf(stage, url, factor) {
  const token = ++renderToken;
  stage.innerHTML = '<div class="gal-file"><small>Načítám dokument…</small></div>';
  try {
    const lib = await loadPdfJs();
    if (!pdfDocs.has(url)) pdfDocs.set(url, await lib.getDocument(url).promise);
    const doc = pdfDocs.get(url);
    const width = Math.max(200, (stage.clientWidth - 12) * factor);
    const box = document.createElement('div');
    box.className = 'pdf-pages';
    stage.replaceChildren(box);
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      if (token !== renderToken) return;                 // mezitím se přepnula příloha / zoom
      const page = await doc.getPage(n);
      const k = width / page.getViewport({ scale: 1 }).width, dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: k * dpr });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width; canvas.height = vp.height;
      canvas.style.width = width + 'px'; canvas.style.height = vp.height / dpr + 'px';
      box.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }
  } catch {
    if (token === renderToken) stage.innerHTML = `<iframe src="${url}#toolbar=0&navpanes=0&view=FitH" title="Dokument"></iframe>`;
  }
}

/* ---------- galerie: jeden náhled, zoom (Ctrl + kolečko, klik, +, −), posuvník ---------- */
const Z_MIN = 1, Z_MAX = 5;
const clampZoom = (z) => Math.min(Z_MAX, Math.max(Z_MIN, z));

/** Vykreslí galerii do `root`: náhled, šipky při více přílohách, zoom, miniatury. */
export async function mountGallery(root, atts) {
  let i = 0, z = 1, pdfTimer;
  const urlOf = await signedUrls(atts);

  const showPreview = (stage, a) => {
    const url = urlOf(a), kind = kindOf(a);
    if (!url) { stage.innerHTML = '<div class="gal-file"><small>Načítám…</small></div>'; return; }
    if (kind === 'pdf') return renderPdf(stage, url, z);
    if (kind === 'img') {
      stage.innerHTML = `<img src="${url}" alt="${esc(a.filename)}">`;
      applyImageZoom(stage);
      return;
    }
    stage.innerHTML = `<div class="gal-file"><b>${esc(extOf(a))}</b><span>${esc(a.filename)}</span><a href="${url}" target="_blank" rel="noopener">Stáhnout / otevřít</a></div>`;
  };

  const applyImageZoom = (stage) => {
    const img = $('img', stage);
    if (!img) return;
    img.className = z > 1 ? 'zoomed' : '';
    img.style.width = z > 1 ? z * 100 + '%' : '';
  };

  /** Změní zoom a zachová bod pod kurzorem (nebo střed) na stejném místě. */
  const setZoom = (stage, a, next, cx = 0.5, cy = 0.5) => {
    next = clampZoom(next);
    if (next === z) return;
    const r = stage.getBoundingClientRect();
    const ax = (stage.scrollLeft + cx * r.width) / stage.scrollWidth, ay = (stage.scrollTop + cy * r.height) / stage.scrollHeight;
    z = next;
    if (kindOf(a) === 'img') {
      applyImageZoom(stage);
      stage.scrollLeft = ax * stage.scrollWidth - cx * r.width; stage.scrollTop = ay * stage.scrollHeight - cy * r.height;
    } else {
      clearTimeout(pdfTimer);                       // PDF se překreslí až po dozvuku kolečka
      pdfTimer = setTimeout(() => showPreview(stage, a), 160);
    }
  };

  const draw = () => {
    const a = atts[i], multi = atts.length > 1, zoomable = kindOf(a) !== 'file';
    root.innerHTML = `<div class="gal-wrap"><div class="gal-stage ${kindOf(a) === 'img' ? 'zoomable' : ''}" data-stage tabindex="0"></div>
      ${multi ? '<button class="gal-nav prev" data-act="prev" aria-label="Předchozí příloha">‹</button><button class="gal-nav next" data-act="next" aria-label="Další příloha">›</button>' : ''}
      ${zoomable ? '<div class="gal-zoom"><button data-act="out" aria-label="Oddálit">−</button><button data-act="in" aria-label="Přiblížit">+</button></div>' : ''}
      </div><div class="gal-meta"><span><a href="${urlOf(a) || '#'}" target="_blank" rel="noopener">${esc(a.filename)}</a> <small>· ${sizeOf(a)}</small></span><small>${i + 1} / ${atts.length}</small></div>
      <div class="gal-thumbs">${atts.map((x, n) => `<button data-i="${n}" class="${n === i ? 'on' : ''}"><b>${esc(extOf(x))}</b>${esc(x.filename)}</button>`).join('')}</div>`;
    const stage = $('[data-stage]', root);
    showPreview(stage, a);

    if (zoomable) {
      /* Ctrl + kolečko (na trackpadu i štípnutí) přibližuje přílohu, ne celou stránku. */
      stage.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && !e.metaKey) return;        // bez Ctrl se jen posouvá obsah
        e.preventDefault();
        const r = stage.getBoundingClientRect();
        setZoom(stage, a, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      }, { passive: false });
      if (kindOf(a) === 'img') stage.onclick = (e) => { const r = stage.getBoundingClientRect(); setZoom(stage, a, z > 1 ? 1 : 2, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
    }
    $$('[data-act]', root).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const act = b.dataset.act;
      if (act === 'in' || act === 'out') return setZoom(stage, a, z + (act === 'in' ? 0.5 : -0.5));
      i = (i + (act === 'next' ? 1 : -1) + atts.length) % atts.length; z = 1; draw();
    }));
    $$('.gal-thumbs button', root).forEach((b) => (b.onclick = () => { i = +b.dataset.i; z = 1; draw(); }));
  };
  draw();
}

/** Příloha u komentáře: otevře se v novém panelu prohlížeče. */
export async function openAttachment(a) {
  const urlOf = await signedUrls([a]);
  const u = urlOf(a);
  if (u) window.open(u, '_blank', 'noopener'); else toast('Přílohu se nepodařilo otevřít.', true);
}
