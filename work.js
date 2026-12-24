// Cómo se ve cada obra: la imagen, la página de un texto o la portada de un libro. También el visor a pantalla completa.
import { AGENTS, KINDS, TARGETS } from './core/rules.js'
import { h, btn, versionName, theVersion, safeName, ext, busy } from './ui.js'
import { openPdf } from './pdf.js'
import { diffText } from './diff.js'

export const FORMAT = { png: 'PNG', jpg: 'JPG', webp: 'WebP', txt: 'Texto', pdf: 'PDF', epub: 'EPUB', docx: 'Word' }
const READ_MAX = 60_000
export const describe = (s, pages) => `${s.kind === 'image' ? 'Imagen: ' : ''}${TARGETS[s.target].label}${pages ? `, ${pages} ${pages === 1 ? 'página' : 'páginas'}` : ''}`

// Archivos de una pantalla: se leen una vez por versión y sus URL se liberan al salir.
export class Files {
  #map = new Map(); #urls = []; #docs = []; #closed = false
  constructor (read) { this.read = read }
  #once (key, make) {
    if (!this.#map.has(key)) { const p = make(); this.#map.set(key, p); p.catch(() => this.#map.delete(key)) }
    return this.#map.get(key)
  }

  #url (blob) { const u = URL.createObjectURL(blob); if (this.#closed) URL.revokeObjectURL(u); else this.#urls.push(u); return u }
  blob (id, v) { return this.#once(`b${id}${v.file}`, () => this.read(id, v)) }
  url (id, v) { return this.#once(`u${id}${v.file}`, async () => this.#url(await this.blob(id, v))) }
  text (id, v) { return this.#once(`t${id}${v.file}`, async () => (await this.blob(id, v)).text()) }
  pdf (id, v) { return this.#once(`p${id}${v.file}`, async () => { const d = await openPdf(await this.blob(id, v)); if (this.#closed) d.close(); else this.#docs.push(d); return d }) }
  page (id, v, n, width) { return this.#once(`g${id}${v.file}/${n}/${width}`, async () => this.#url(await (await this.pdf(id, v)).page(n, width))) }
  close () { this.#closed = true; this.#urls.forEach(u => URL.revokeObjectURL(u)); this.#docs.forEach(d => d.close()) }
}

const loaded = (img, src) => new Promise((resolve, reject) => { img.onload = () => resolve(img); img.onerror = () => reject(new Error('El archivo está dañado y no se puede mostrar.')); img.src = src })

export function excerpt (text) {
  const parts = text.trim().slice(0, 1800).split(/\n+/).filter(p => p.trim())
  return h('div', { class: 'sheet' }, parts.map(p => h('p', {}, p.replace(/^#+\s*/, ''))))
}
export const cover = (name, format, note) => h('div', { class: 'cover' }, h('strong', {}, name), note && h('p', { class: 'cover-note' }, note), h('span', {}, format))

// Pone la obra dentro del marco. Devuelve un dato extra (páginas) si lo hay. Nunca deja el hueco vacío: si falla, portada con aviso.
export async function fill (frame, s, v, files) {
  const mine = frame.token = {}; const type = ext(v)
  const put = (el, ratio) => { if (frame.token !== mine) return; frame.style.setProperty('--r', Math.max(0.45, Math.min(2.1, ratio))); frame.replaceChildren(el) }
  try {
    if (s.kind === 'image') { const img = await loaded(h('img', { alt: '' }), await files.url(s.id, v)); put(img, img.naturalWidth / img.naturalHeight); return {} }
    if (s.kind === 'text') { put(excerpt(await files.text(s.id, v)), 0.74); return {} }
    if (type === 'pdf') {
      put(cover(s.name, 'Abriendo el PDF…'), 0.7)
      const doc = await files.pdf(s.id, v); const img = await loaded(h('img', { alt: '' }), await files.page(s.id, v, 1, 900))
      put(img, img.naturalWidth / img.naturalHeight); return { pages: doc.pages }
    }
    put(cover(s.name, FORMAT[type]), 0.7); return {}
  } catch (e) {
    const what = e.name === 'PasswordException' ? 'Este PDF tiene contraseña y no se puede mostrar.' : type === 'pdf' ? 'Este PDF está dañado o no se puede mostrar.' : e.message
    put(cover(s.name, FORMAT[type], what), 0.7); return { error: what }
  }
}

const paragraphs = text => text.split(/\n{1,}/).filter(p => p.trim()).map((p, i, all) => /^#+\s/.test(p) || (!i && all.length > 1 && p.length < 80 && !/[.!?…]$/.test(p)) ? h('h3', {}, p.replace(/^#+\s*/, '')) : h('p', {}, p))

function changesView (before, after) {
  const parts = diffText(before.trim(), after.trim())
  const box = h('div', { class: 'reading diff' }); const changes = parts.filter((p, i) => p.op !== '=' && !(p.op === '+' && parts[i - 1]?.op === '-')).length
  let line = h('p'); box.append(line)
  for (const p of parts) {
    p.text.split(/(\n+)/).forEach(t => {
      if (/^\n+$/.test(t)) { if (p.op !== '-' && line.childNodes.length) { line = h('p'); box.append(line) } else if (p.op === '-') line.append(' ') } else if (t) line.append(p.op === '=' ? t : h(p.op === '+' ? 'ins' : 'del', {}, t))
    })
  }
  return [h('p', { class: 'note' }, changes ? `${changes} ${changes === 1 ? 'cambio' : 'cambios'}. Lo quitado va tachado y lo nuevo, subrayado.` : 'No hay ningún cambio entre las dos versiones.'), box]
}

// Visor. mode 'ver' enseña la obra; 'cambios' compara un texto con su versión anterior.
export function viewer (s, v, files, mode, leave, setMode) {
  const compare = s.kind === 'text' && v.n > 0; let closed = false; let page = 1; let pages = 0
  const title = h('h2', { tabindex: -1, id: 'viewer-title' }, s.name); const body = h('div', { class: 'viewer-body', tabindex: 0, role: 'region', 'aria-labelledby': 'viewer-title' })
  const tab = (m, text) => h('a', { href: '#', role: 'button', 'aria-pressed': String(m === mode), onclick: e => { e.preventDefault(); if (m !== mode) setMode(m) } }, text)
  const save = btn('Descargar', async () => {
    try { busy(save, true, 'Descargando…'); await files.save(s, v) } catch (e) { body.prepend(h('p', { class: 'error', role: 'alert' }, e.message)) }
    busy(save, false)
  }, 'quiet')
  const count = h('span', { role: 'status' }); const back = btn('Anterior', () => turn(-1), 'quiet'); const next = btn('Siguiente', () => turn(1), 'quiet')
  const pager = h('div', { class: 'pager', hidden: true }, back, count, next)
  const d = h('dialog', { class: 'viewer', 'aria-labelledby': 'viewer-title', oncancel: e => { e.preventDefault(); leave() }, onkeydown: e => { if (pages && e.key === 'ArrowLeft') turn(-1); if (pages && e.key === 'ArrowRight') turn(1) } },
    h('div', { class: 'viewer-top' }, h('div', { class: 'heading' }, title, h('p', { class: 'sub' }, versionName(v.n))), compare && h('div', { class: 'tabs' }, tab('ver', 'Leer'), tab('cambios', 'Ver cambios')), pager, h('div', { class: 'row' }, save, btn('Cerrar', leave, 'quiet'))), body)
  async function turn (by) {
    const to = Math.min(pages, Math.max(1, page + by)); if (to === page && by) return
    page = to; count.textContent = `${page} de ${pages}`; back.disabled = page === 1; next.disabled = page === pages
    try {
      const src = await files.page(s.id, v, page, 1500); if (closed || page !== to) return
      body.replaceChildren(await loaded(h('img', { alt: `Página ${page}` }), src)); body.scrollTop = 0
    } catch { if (!closed) body.replaceChildren(h('p', { class: 'error', role: 'alert' }, `No se puede mostrar la página ${to}.`)) }
  }
  async function load () {
    try {
      if (s.kind === 'image') return body.replaceChildren(await loaded(h('img', { alt: `${s.name}, ${theVersion(v.n)}` }), await files.url(s.id, v)))
      if (ext(v) === 'pdf') { pages = (await files.pdf(s.id, v)).pages; if (closed) return; pager.hidden = pages < 2; return turn(0) }
      if (ext(v) !== 'txt') return body.replaceChildren(h('p', { class: 'reading' }, `Los libros en ${FORMAT[ext(v)]} no se leen aquí. Descárgalo para abrirlo en tu lector.`))
      const text = await files.text(s.id, v); if (closed) return
      if (compare && mode === 'cambios') { const old = await files.text(s.id, s.versions[v.n - 1]); if (!closed) body.replaceChildren(...changesView(old, text)); return }
      body.replaceChildren(h('div', { class: 'reading' }, paragraphs(text.slice(0, READ_MAX)), text.length > READ_MAX && h('p', { class: 'note' }, 'Aquí se ve solo el principio. Descárgalo para leerlo entero.')))
    } catch (e) { if (!closed) body.replaceChildren(h('p', { class: 'error', role: 'alert' }, ext(v) === 'pdf' ? 'Este PDF está dañado, tiene contraseña o no se puede mostrar.' : e.message)) }
  }
  document.body.append(d); d.showModal(); title.focus(); load()
  return { agent: mode, changed () {}, close () { closed = true; d.close(); d.remove() } }
}

export const fileName = (s, v, what = v.n === 0 ? 'original' : `v${v.n}`) => `${safeName(s.name)}-${what}.${ext(v)}`
export const madeBy = (s, agent) => agent === 'autor' ? 'Corregiste' : s.kind === 'text' ? 'Reescribió' : 'Dibujó'
export const label = agent => AGENTS[agent].label
