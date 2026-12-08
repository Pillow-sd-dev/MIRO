/* MIRO – přílohy: příprava a nahrání souborů, galerie s jedním náhledem a přibližováním. */
import { BUCKET, MAX_FILE_BYTES } from './config.js?v=35';
import { sb, state } from './state.js?v=35';
import { $, $$, esc, toast } from './util.js?v=35';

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
    const type = MIME_BY_EXT[extLower(f.name)] || f.type || 'application/octet-stream';
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: type });
    if (up.error) { failed++; toast(`Nahrání „${f.name}“ selhalo: ${up.error.message}`, true); continue; }
    const { error } = await sb.from('ticket_attachments').insert({
      ticket_id: ticketId, comment_id: commentId, storage_path: path, filename: f.name || 'soubor',
      size_bytes: f.size, mime_type: type, uploaded_by: state.me.id,
    });
    if (error) { failed++; toast(error.message, true); }
  }
  return failed;
}

/* ---------- náhledy 3 × 4 cm (obrázek, 1. strana PDF, jinak přípona) ---------- */
/* Druhy příloh podle typu/přípony: img, pdf, doc (Word), sheet (Excel, CSV), text, file (jen stažení). */
const KIND_BY_EXT = { docx: 'doc', xlsx: 'sheet', xls: 'sheet', xlsm: 'sheet', ods: 'sheet', csv: 'sheet', tsv: 'sheet', txt: 'text', md: 'text', log: 'text', json: 'text', xml: 'text' };
const MIME_BY_EXT = {
  txt: 'text/plain', log: 'text/plain', md: 'text/markdown', json: 'application/json', xml: 'text/xml', csv: 'text/csv', tsv: 'text/tab-separated-values',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
};
const extLower = (name) => String(name || '').split('.').pop().toLowerCase();
const fileKind = (mime, name) => (/^image\//.test(mime || '') ? 'img' : mime === 'application/pdf' ? 'pdf' : KIND_BY_EXT[extLower(name)] || 'file');
const extName = (name) => ((name || '').split('.').pop() || 'SOUBOR').toUpperCase().slice(0, 4);

/** Naplní dlaždici náhledem; `src` je URL nebo File. Chyby nechají jen štítek s příponou. */
async function thumbInto(box, { mime, name, url, file }) {
  const label = () => { box.innerHTML = `<b class="ext">${esc(extName(name))}</b>`; };
  const kind = fileKind(mime, name);
  try {
    if (kind === 'img') {
      const src = url || URL.createObjectURL(file);
      box.innerHTML = `<img src="${src}" alt="" draggable="false">`;
    } else if (kind === 'pdf') {
      label();
      const lib = await loadPdfJs();
      const doc = await lib.getDocument(file ? { data: await file.arrayBuffer() } : url).promise;
      const page = await doc.getPage(1), dpr = window.devicePixelRatio || 1;
      const k = (box.clientWidth * dpr) / page.getViewport({ scale: 1 }).width;
      const vp = page.getViewport({ scale: k });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      box.replaceChildren(canvas);
    } else if (kind === 'text') {
      label();
      const buf = await (file ? file.slice(0, 600).arrayBuffer() : fetch(url).then((r) => r.arrayBuffer()));
      box.innerHTML = `<pre class="snip">${esc(decodeText(buf.slice(0, 600)).slice(0, 420))}</pre>`;
    } else label();
  } catch { label(); }
}

/** Vybrané soubory před odesláním: dlaždice s náhledem a tlačítkem pro odebrání. */
export function renderChips(el, list) {
  el.innerHTML = list.map((f, i) => `<div class="tile"><div class="tbox" data-th="${i}"></div>
    <div class="tname" title="${esc(f.name)}">${esc(f.name)}</div>
    <button type="button" class="tx" data-i="${i}" aria-label="Odebrat přílohu ${esc(f.name)}">×</button></div>`).join('');
  list.forEach((f, i) => thumbInto($(`[data-th="${i}"]`, el), { mime: f.type, name: f.name, file: f }));
  $$('.tx', el).forEach((b) => (b.onclick = () => { list.splice(+b.dataset.i, 1); renderChips(el, list); }));
}

/** Přílohy u komentáře: dlaždice 3 × 4 cm; klik = stažení, šipka ↑ = přesun k přílohám ticketu. */
export const tilesHtml = (atts, canMove) => atts.map((a) => `<div class="tile" data-a="${a.id}">
  <button type="button" class="tbox" data-dl="${a.id}" title="Stáhnout: ${esc(a.filename)}"></button>
  <div class="tname" title="${esc(a.filename)}">${esc(a.filename)}</div>
  ${canMove(a) ? `<button type="button" class="tup" data-mv="${a.id}" title="Přesunout k přílohám ticketu" aria-label="Přesunout k přílohám ticketu">↑</button>` : ''}</div>`).join('');

export async function mountTiles(root, atts, onMove) {
  const urlOf = await signedUrls(atts);
  atts.forEach((a) => {
    const box = $(`[data-dl="${a.id}"]`, root);
    if (!box) return;
    thumbInto(box, { mime: a.mime_type, name: a.filename, url: urlOf(a) });
    box.onclick = () => downloadAttachment(a);
    const mv = $(`[data-mv="${a.id}"]`, root);
    if (mv) mv.onclick = (e) => { e.stopPropagation(); mv.disabled = true; onMove(a); };
  });
}

/** Stáhne soubor (ne jen otevře v novém panelu). */
export async function downloadAttachment(a) {
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(a.storage_path, 300, { download: a.filename });
  if (error || !data?.signedUrl) return toast('Přílohu se nepodařilo stáhnout.', true);
  const l = document.createElement('a');
  l.href = data.signedUrl; l.download = a.filename;
  document.body.appendChild(l); l.click(); l.remove();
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
const kindOf = (a) => fileKind(a.mime_type, a.filename);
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

async function renderPdf(stage, url, factor, anchor) {
  const token = ++renderToken;
  if (!anchor) stage.innerHTML = '<div class="gal-file"><small>Načítám dokument…</small></div>';
  try {
    const lib = await loadPdfJs();
    if (!pdfDocs.has(url)) pdfDocs.set(url, await lib.getDocument(url).promise);
    const doc = pdfDocs.get(url);
    const width = Math.max(200, (stage.clientWidth - 12) * factor);
    const box = document.createElement('div');
    box.className = 'pdf-pages';
    if (!anchor) stage.replaceChildren(box);               // první vykreslení: stránky naskakují postupně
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
    if (anchor && token === renderToken) {                 // zoom: ostrý překres se vymění za roztažený náhled beze skoku
      const at = pointAt(stage, anchor);
      stage.replaceChildren(box);
      scrollToPoint(stage, at, anchor);
    }
  } catch {
    if (token === renderToken) stage.innerHTML = `<iframe src="${url}#toolbar=0&navpanes=0&view=FitH" title="Dokument"></iframe>`;
  }
}

/* ---------- Word, Excel, CSV a textové soubory (zpracování přímo v prohlížeči) ---------- */
const MAMMOTH = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';
const SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
const scripts = new Map();
const loadScript = (src) => scripts.get(src) || scripts.set(src, new Promise((ok, fail) => {
  const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => fail(new Error(src)); document.head.appendChild(el);
})).get(src);

export const loadSheetJs = () => loadScript(SHEETJS);

/** UTF-8, a když to nejde (starší CSV z Excelu), Windows-1250. */
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1250').decode(buf); }
}

const SAFE_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'STRONG', 'EM', 'B', 'I', 'U', 'SUB', 'SUP', 'BR', 'A', 'IMG', 'SPAN', 'DIV']);
/** Vyčistí HTML z Wordu: jen povolené značky, odkazy http(s)/mailto, obrázky jen data:image. */
function safeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (node) => [...node.children].forEach((el) => {
    if (!SAFE_TAGS.has(el.tagName)) { el.replaceWith(...[...el.childNodes]); return; }   // neznámá značka: ponechá se jen text
    [...el.attributes].forEach((at) => {
      const n = at.name, v = at.value;
      const ok = (n === 'href' && /^(https?:|mailto:)/i.test(v)) || (n === 'src' && /^data:image\//i.test(v)) || n === 'colspan' || n === 'rowspan' || n === 'alt';
      if (!ok) el.removeAttribute(n);
    });
    if (el.tagName === 'A') { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    walk(el);
  });
  walk(doc.body);
  return doc.body.innerHTML;
}

function sheetNode(wb) {
  const root = document.createElement('div');
  root.className = 'sheet-view zwrap';
  const names = wb.SheetNames;
  const draw = (n) => {
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[names[n]], { header: 1, raw: false, defval: '' });
    const cut = rows.length > 500, shown = rows.slice(0, 500).map((r) => r.slice(0, 60));
    root.innerHTML = `${names.length > 1 ? `<div class="sheet-tabs">${names.map((nm, k) => `<button type="button" data-k="${k}" class="${k === n ? 'on' : ''}">${esc(nm)}</button>`).join('')}</div>` : ''}
      <div class="sheet-scroll"><table class="sheet"><tbody>${shown.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('') || '<tr><td>Prázdný list</td></tr>'}</tbody></table></div>
      ${cut ? `<small class="mut">Zobrazeno prvních 500 z ${rows.length} řádků – celý soubor si stáhněte.</small>` : ''}`;
    root.querySelectorAll('.sheet-tabs button').forEach((b) => (b.onclick = () => draw(+b.dataset.k)));
  };
  draw(0);
  return root;
}

const textNode = (txt) => {
  const pre = document.createElement('pre');
  pre.className = 'txt-view zwrap';
  pre.textContent = txt.length > 200000 ? txt.slice(0, 200000) + '\n… (zkráceno, celý soubor si stáhněte)' : txt;
  return pre;
};

export async function renderOffice(stage, kind, url, name) {
  const token = ++renderToken;
  stage.innerHTML = '<div class="gal-file"><small>Načítám dokument…</small></div>';
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    let node;
    if (kind === 'doc') {
      if (extLower(name) !== 'docx') throw new Error('doc');
      await loadScript(MAMMOTH);
      const { value } = await window.mammoth.convertToHtml({ arrayBuffer: buf });
      node = document.createElement('div'); node.className = 'doc-view zwrap'; node.innerHTML = safeHtml(value) || '<p class="mut">Dokument je prázdný.</p>';
    } else if (kind === 'sheet') {
      await loadScript(SHEETJS);
      const isText = ['csv', 'tsv'].includes(extLower(name));
      node = sheetNode(window.XLSX.read(isText ? decodeText(buf) : buf, { type: isText ? 'string' : 'array' }));
    } else node = textNode(decodeText(buf));
    if (token === renderToken) stage.replaceChildren(node);
  } catch {
    if (token === renderToken) stage.innerHTML = `<div class="gal-file"><b>${esc(extLower(name).toUpperCase())}</b><span>${esc(name)}</span><small>Náhled tohoto souboru není k dispozici.</small><a href="${url}" target="_blank" rel="noopener">Stáhnout / otevřít</a></div>`;
  }
}

/** Poměrná poloha bodu pod kurzorem v celém obsahu (0–1) a zpět – drží zoom na místě kurzoru. */
const pointAt = (stage, { cx, cy }) => ({
  x: (stage.scrollLeft + cx * stage.clientWidth) / stage.scrollWidth,
  y: (stage.scrollTop + cy * stage.clientHeight) / stage.scrollHeight,
});
const scrollToPoint = (stage, p, { cx, cy }) => {
  stage.scrollLeft = p.x * stage.scrollWidth - cx * stage.clientWidth;
  stage.scrollTop = p.y * stage.scrollHeight - cy * stage.clientHeight;
};

/* ---------- galerie: jeden náhled, zoom (Ctrl + kolečko, klik, +, −), posuvník ---------- */
const Z_MIN = 1, Z_MAX = 5;
const clampZoom = (z, min = Z_MIN) => Math.min(Z_MAX, Math.max(min, z));

/** Vykreslí galerii do `root`: náhled, šipky při více přílohách, zoom, miniatury. */
export async function mountGallery(root, atts) {
  let i = 0, z = 1, pdfTimer;
  const urlOf = await signedUrls(atts);

  const showPreview = (stage, a) => {
    const url = urlOf(a), kind = kindOf(a);
    if (!url) { stage.innerHTML = '<div class="gal-file"><small>Načítám…</small></div>'; return; }
    if (kind === 'pdf') return renderPdf(stage, url, z);
    if (['doc', 'sheet', 'text'].includes(kind)) return renderOffice(stage, kind, url, a.filename).then(() => applyZwrap(stage));
    if (kind === 'img') {
      stage.innerHTML = `<img src="${url}" alt="${esc(a.filename)}">`;
      applyImageZoom(stage);
      return;
    }
    stage.innerHTML = `<div class="gal-file"><b>${esc(extOf(a))}</b><span>${esc(a.filename)}</span><a href="${url}" target="_blank" rel="noopener">Stáhnout / otevřít</a></div>`;
  };

  /** Word/Excel/text se přibližují CSS zoomem (obsah se přeskládá, posuvníky zůstávají). */
  const applyZwrap = (stage) => { const w = $('.zwrap', stage); if (w) w.style.zoom = z; };

  const applyImageZoom = (stage) => {
    const img = $('img', stage);
    if (!img) return;
    img.className = z > 1 ? 'zoomed' : '';
    img.style.width = z > 1 ? z * 100 + '%' : '';
  };

  /** Změní zoom a zachová bod pod kurzorem (nebo střed) na stejném místě. */
  const setZoom = (stage, a, next, cx = 0.5, cy = 0.5) => {
    next = clampZoom(next, kindOf(a) === 'sheet' ? 0.5 : Z_MIN);
    if (next === z) return;
    const anchor = { cx, cy };
    if (kindOf(a) === 'img') {
      const img = $('img', stage);
      if (!img || !img.naturalWidth) return;
      /* skutečně viditelný obrázek (při zoomu 1 je vycentrovaný uvnitř boxu – contain) */
      const shown = () => {
        const r = img.getBoundingClientRect(), k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
        const w = img.naturalWidth * k, h = img.naturalHeight * k;
        return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, w, h };
      };
      const sr = stage.getBoundingClientRect(), mx = sr.left + cx * sr.width, my = sr.top + cy * sr.height;
      const s0 = shown(), fx = (mx - s0.left) / s0.w, fy = (my - s0.top) / s0.h;
      z = next;
      applyImageZoom(stage);
      const s1 = shown();                                  // po překreslení rozložení: posun, aby bod zůstal pod kurzorem
      stage.scrollLeft += s1.left + fx * s1.w - mx; stage.scrollTop += s1.top + fy * s1.h - my;
    } else if (['doc', 'sheet', 'text'].includes(kindOf(a))) {
      z = next; applyZwrap(stage);
    } else {
      /* PDF: stránky se hned roztáhnou (CSS), ostrý překres přijde po dozvuku kolečka */
      const f = next / z, p = pointAt(stage, anchor);
      z = next;
      $$('canvas', stage).forEach((c) => { c.style.width = parseFloat(c.style.width) * f + 'px'; c.style.height = parseFloat(c.style.height) * f + 'px'; });
      scrollToPoint(stage, p, anchor);
      clearTimeout(pdfTimer);
      pdfTimer = setTimeout(() => renderPdf(stage, urlOf(a), z, anchor), 200);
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
