import { KINDS, TARGETS, AUDIENCES, AGENTS, MAX_TEXT, kindOf } from './core/rules.js'
import { connect, mimeOf } from './api.js'
import { isNative, share } from './platform.js'
import { filePicker } from './picker.js'
import { Files, FORMAT, cover, excerpt, fileName } from './work.js'
import { miniField } from './field.js'
import { currents } from './currents.js'
import { demo } from './demo.js'
import { statusLine, critics } from './state.js'
import { sessionScreen } from './session.js'
import { openPdf } from './pdf.js'
import { root, h, btn, busy, header, ext, calm } from './ui.js'

let api; let screen = null

// Guardar un archivo en el aparato: descarga en el navegador, menú de compartir en la app.
const saver = files => async (s, v) => {
  const blob = await files.blob(s.id, v); const name = fileName(s, v)
  if (isNative) return share({ title: s.name, text: '', files: [{ name, type: mimeOf(v.file), bytes: new Uint8Array(await blob.arrayBuffer()) }] })
  const url = URL.createObjectURL(blob); h('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// ---------- lista ----------
async function listScreen () {
  const list = await api.list(); if (!list.length) return emptyScreen()
  const files = new Files(api.file); const box = { w: 132, h: 156 }
  const el = h('main', { class: 'page' }, header('Kraken'),
    h('div', { class: 'list-head' }, h('h2', {}, 'Tus obras'), h('a', { class: 'btn', href: '#/nueva' }, 'Traer una obra')),
    h('ul', { class: 'shelf' }, list.map((s, i) => {
      const v = s.versions[s.best ?? s.versions.length - 1]; const thumb = h('span', { class: `thumb ${s.kind}` })
      thumbnail(thumb, box, s, v, files)
      return h('li', { style: `--i:${Math.min(i, 8)}` }, h('a', { 'data-id': s.id, href: `#/s/${s.id}`, class: s.status }, thumb, h('span', { class: 'shelf-text' }, h('strong', {}, s.name), h('span', { class: 'shelf-kind' }, KINDS[s.kind].label), h('span', {}, statusLine(s, api.mode)))))
    })))
  return { el, close: () => files.close() }
}
async function thumbnail (el, box, s, v, files) {
  const put = (inner, ratio) => {
    const W = box.w - 28; const H = box.h - 28; const w = Math.min(W, H * ratio); const hh = w / ratio; const work = { x: (box.w - w) / 2, y: (box.h - hh) / 2, w, h: hh }
    const hole = h('span', { class: 'hole' }, inner); Object.assign(hole.style, { left: `${work.x}px`, top: `${work.y}px`, width: `${w}px`, height: `${hh}px` })
    el.replaceChildren(miniField(work, box, Object.fromEntries(Object.entries(v.reviews).map(([a, r]) => [a, r.score]))), hole)
  }
  const plain = () => put(cover('', FORMAT[ext(v)]), 0.72); plain()
  try {
    if (s.kind === 'image') { const img = h('img', { alt: '' }); img.onload = () => put(img, Math.max(0.5, Math.min(2, img.naturalWidth / img.naturalHeight))); img.onerror = plain; img.src = await files.url(s.id, v) }
    if (s.kind === 'text') put(excerpt((await files.text(s.id, v)).slice(0, 500)), 0.74)
  } catch { plain() }
}

function emptyScreen () {
  const show = demo(); const again = () => show.restart(); addEventListener('kraken:quieto', again)
  const el = h('main', { class: 'page home' }, header('Kraken'), show.el,
    h('div', { class: 'welcome' }, h('p', { class: 'lead-text' }, `Trae una imagen, un cuento o un libro. ${critics} lo puntúan, ${AGENTS.chatgpt.label} o tú hacéis la versión siguiente y te quedas con la mejor.`),
      h('a', { class: 'btn large', href: '#/nueva' }, 'Traer mi primera obra')))
  return { el, ready: show.ready, close () { removeEventListener('kraken:quieto', again); show.close() } }
}

// ---------- obra nueva ----------
const DRAFT = 'kraken:texto-nuevo'
function newScreen () {
  let kind = null; let file = null; let timer = 0; let seen = 0; let suggested = null
  const name = h('input', { id: 'name', name: 'name', required: true, maxlength: 80, autocomplete: 'off' })
  const text = h('textarea', { id: 'text', rows: 9, value: localStorage.getItem(DRAFT) ?? '', oninput: () => { try { localStorage.setItem(DRAFT, text.value) } catch {} clearTimeout(timer); timer = setTimeout(typed, 250) } })
  const picker = filePicker({
    types: [...new Set(Object.values(KINDS).flatMap(k => k.types))], label: 'Elige un archivo', wrong: 'Ese archivo no sirve. Trae una imagen (PNG, JPG, WebP), un texto o un libro (PDF, EPUB, Word).',
    hint: isNative ? 'Imagen, texto, PDF, EPUB o Word' : 'O suéltalo o pégalo aquí. Imagen, texto, PDF, EPUB o Word.',
    ontext: t => { text.value = t; text.dispatchEvent(new Event('input')) },
    onpick: (f, bytes, type) => {
      err.textContent = ''; const k = kindOf(bytes); const base = f.name.replace(/\.\w+$/, '')
      if ((!name.value.trim() || name.value === suggested) && !/^(image|imagen|captura|screenshot|img|obra|document|documento)?[\s_\d.-]*$/i.test(base)) name.value = suggested = base.replace(/[_-]+/g, ' ').trim().slice(0, 80)
      if (k === 'text') { picker.clear(); text.value = new TextDecoder().decode(bytes); file = null; return typed() }
      file = f; setKind(k); note.textContent = ''; const mine = ++seen
      if (type === 'txt') note.textContent = `Este texto pasa de ${MAX_TEXT.toLocaleString('es')} caracteres: se tratará como un libro.`
      if (type === 'pdf') openPdf(f).then(async d => {
        if (mine === seen) note.textContent = `${d.pages} ${d.pages === 1 ? 'página' : 'páginas'}`
        const page = await d.page(1, 700).catch(() => null); d.close(); if (page && mine === seen) picker.preview(page)
      }, e => { if (mine === seen) note.textContent = e.name === 'PasswordException' ? 'Este PDF tiene contraseña: las IA no podrán leerlo.' : 'Este PDF parece dañado. Compruébalo antes de seguir.' })
    }
  })
  const target = h('select', { id: 'target' }); const options = (id, map) => h('select', { id }, Object.entries(map).map(([k, o]) => h('option', { value: k }, o.label))); const audience = options('audience', AUDIENCES)
  const notes = h('textarea', { id: 'notes', rows: 3, maxlength: 1000 }); const note = h('p', { class: 'note', role: 'status' }); const err = h('p', { class: 'error', role: 'alert' })
  const round = (n, t) => h('label', {}, h('input', { type: 'radio', name: 'rounds', value: String(n), checked: n === 1 }), h('span', {}, t))
  const send = h('button', { class: 'btn' }, 'Empezar'); const box = (id, label, input) => h('div', { class: 'field-box' }, h('label', { for: id }, label), input)
  const what = h('h2'); const textLabel = h('label', { for: 'text' }); const writing = h('div', { class: 'field-box' }, textLabel, text)
  const other = btn('Quitar el archivo', () => { file = null; seen++; picker.clear(); typed() }, 'quiet')
  const fields = h('div', { class: 'fields', hidden: true }, h('div', {}, what, note), box('name', 'Nombre', name), h('div', { class: 'pair' }, box('target', '¿Para qué es?', target), box('audience', 'Público', audience)),
    h('fieldset', { class: 'field-box' }, h('legend', {}, 'Rondas de mejora'), h('div', { class: 'seg' }, round(1, '1 ronda'), round(2, '2 rondas'))), box('notes', 'Indicaciones para las IA (si quieres)', notes), err, send)
  function setKind (k) {
    if (k !== kind) { kind = k; if (k) target.replaceChildren(...Object.entries(TARGETS).filter(([, t]) => t.kind === k).map(([id, t]) => h('option', { value: id }, t.label))) }
    fields.hidden = !k; form.classList.toggle('ready', !!k); if (k) what.textContent = KINDS[k].label
    writing.hidden = !!file; other.hidden = !file; picker.el.hidden = !file && !!k
  }
  function typed () {
    if (file) return
    const t = text.value; const k = t.trim() ? kindOf(new TextEncoder().encode(t)) ?? 'text' : null
    note.textContent = k === 'book' ? `Son ${t.length.toLocaleString('es')} caracteres, más de ${MAX_TEXT.toLocaleString('es')}: se tratará como un libro.` : k ? `${t.length.toLocaleString('es')} caracteres` : ''
    text.rows = k ? 16 : 9; textLabel.textContent = k ? 'Tu texto' : 'O escribe o pega un texto'; setKind(k)
  }
  const form = h('form', { class: 'new', novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; clearTimeout(timer); typed()
    if (!kind) return
    if (!name.value.trim()) { err.textContent = 'Falta el nombre.'; return name.focus() }
    busy(send, true, 'Guardando…')
    try {
      const s = await api.create({ name: name.value, target: target.value, audience: audience.value, rounds: Number(new FormData(form).get('rounds')), notes: notes.value, ...(file ? { file } : { text: text.value }) })
      if (!file) localStorage.removeItem(DRAFT)
      location.replace(`#/s/${s.id}`)
    } catch (e) { err.textContent = e.message; busy(send, false) }
  } }, h('div', { class: 'source' }, picker.el, other, writing), fields)
  typed()
  return { el: h('main', { class: 'page' }, header('Obra nueva', null, '#/'), form), close () { clearTimeout(timer); seen++; picker.close() } }
}

// ---------- rutas ----------
let turn = 0
async function route () {
  const mine = ++turn
  const [, a, id, what] = location.hash.split('/')
  if (a === 's' && screen?.id === id) return screen.panel(what)
  let next
  try {
    api ??= await connect()
    if (a === 's' && id) { const files = { blob: api.file }; next = await sessionScreen(api, id, saver(files)) } else next = a === 'nueva' ? newScreen() : await listScreen()
  } catch (e) {
    next = { el: h('main', { class: 'page' }, header('Kraken', null, a && api ? '#/' : null), h('p', { class: 'error', role: 'alert' }, e.message), btn('Probar otra vez', route)), close () {} }
  }
  if (mine !== turn) return next.close()
  const first = !screen
  // La obra viaja de la lista a su pantalla y vuelve; el resto se funde.
  const old = screen; const thumb = id => root.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('moving')
  const swap = () => { old?.close(); screen = next; currents.scene(); root.replaceChildren(next.el); scrollTo(0, 0); next.ready?.(); if (old?.id && !next.id) thumb(old.id) }
  if (first || calm() || !document.startViewTransition || document.hidden) swap()
  else { if (next.id) thumb(next.id); const move = document.startViewTransition(swap); move.ready.catch(() => {}); move.finished.finally(() => root.querySelector('.moving')?.classList.remove('moving')); await move.updateCallbackDone; if (mine !== turn) return }
  document.title = a ? `${next.el.querySelector('h1').textContent} - Kraken` : 'Kraken'
  if (!first) next.el.querySelector('h1').focus({ preventScroll: true })
  if (a === 's' && what) next.panel?.(what)
}
// Soltar un archivo fuera del recuadro no debe sacar al navegador de la página.
for (const t of ['dragover', 'drop']) addEventListener(t, e => e.preventDefault())
addEventListener('kraken:quieto', currents.wake)
addEventListener('hashchange', route)
currents.start()
route()
if (!isNative && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
