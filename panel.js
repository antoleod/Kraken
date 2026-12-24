// Panel de una IA: su crítica completa o los pasos para hacer su encargo a mano.
import { AGENTS, CRITICS, KINDS, MAX_TEXT } from './core/rules.js'
import { mimeOf } from './api.js'
import { isNative, share, copyText, openUrl } from './platform.js'
import { filePicker } from './picker.js'
import { fileName } from './work.js'
import { agentState, critics, made, mine, taskKey } from './state.js'
import { h, btn, busy, num, theVersion } from './ui.js'

const SITES = { gemini: 'https://gemini.google.com/app', muse: 'https://www.meta.ai/', chatgpt: 'https://chatgpt.com/' }
const readText = isNative ? async () => (await globalThis.Capacitor.Plugins.Clipboard.read()).value : navigator.clipboard?.readText && (() => navigator.clipboard.readText())
const canShare = isNative || !!navigator.canShare

export function agentPanel (ctx, agent) {
  const label = AGENTS[agent].label; const author = agent === 'autor'; const critic = CRITICS.includes(agent)
  const n = ctx.shown(); const v = ctx.s.versions[n]; const kind = ctx.s.kind; const one = KINDS[kind].one
  let closed = false; let picker = null; let working = false; let sending = false
  const title = h('h2', { tabindex: -1, id: 'panel-title' }, author ? 'Tu corrección' : label); const sub = h('p', { class: 'sub' })
  const body = h('div', { class: 'panel-body' })
  const d = h('dialog', { class: `panel by-${agent}`, 'aria-labelledby': 'panel-title', oncancel: e => { e.preventDefault(); ctx.leave() }, onclick: e => { if (e.target === d) ctx.leave() } },
    h('div', { class: 'panel-in' }, h('div', { class: 'panel-top' }, h('div', { class: 'heading' }, title, sub), btn('Cerrar', ctx.leave, 'quiet')), body))

  const list = (head, items) => items.length ? [h('h3', {}, head), h('ul', {}, items.map(x => h('li', {}, x)))] : []
  const asked = from => Object.entries(from.reviews).flatMap(([id, r]) => list(`Lo que pide ${AGENTS[id].label}`, r.changes))
  function show () {
    const a = agentState(ctx.s, agent, n, ctx.api.mode)
    if (a.state === 'scored') {
      sub.textContent = `Su crítica de ${theVersion(n)}`
      return body.replaceChildren(h('p', { class: 'verdict' }, h('span', { class: 'score' }, h('b', {}, num(a.review.score)), h('span', {}, '/10')), a.review.phrase && h('span', {}, a.review.phrase)),
        ...list('Funciona', a.review.good), ...list('Cambiaría', a.review.changes))
    }
    if (a.state === 'turn') return hand()
    if (a.state === 'auto') {
      sub.textContent = 'Trabajando…'
      return body.replaceChildren(h('p', {}, critic ? `Está mirando ${theVersion(n)}. Su nota aparecerá aquí sola.` : `Está haciendo la versión ${n + 1}. Aparecerá aquí sola.`), btn('Hacerlo a mano', hand, 'quiet'))
    }
    if (a.state === 'made') {
      const changes = asked(ctx.s.versions[a.made - 1]); sub.textContent = made(ctx.s, agent, `la versión ${a.made}`)
      return body.replaceChildren(...(changes.length ? changes : [h('p', {}, 'Nadie pidió cambios concretos: solo se mejoró el acabado.')]))
    }
    sub.textContent = a.text
    body.replaceChildren(h('p', {}, a.state === 'failed' ? `${ctx.s.error} Cierra este panel y pulsa Reintentar.`
      : ctx.s.status === 'failed' ? 'Esta obra está parada. Cierra este panel y pulsa Reintentar.'
        : critic ? 'No llegó a puntuar esta versión.'
          : ctx.s.status === 'done' ? 'Te quedaste con una versión anterior o la nota ya era muy alta: no ha hecho falta otra.'
            : author ? `Cuando ${critics} den su nota, tendrás aquí la lista de cambios para corregir el libro.` : `Hará la versión ${n + 1} cuando ${critics} den su nota.`))
  }

  const step = (head, ...kids) => h('li', {}, h('h3', {}, head), ...kids)
  // Llevar el archivo a la IA. En un texto no hace falta: va dentro del encargo.
  function bring (s) {
    const said = h('p', { class: 'hint', role: 'status' }); const blob = ctx.files.blob(ctx.id, v); blob.catch(() => {})
    const send = canShare && btn(`Compartir ${one}`, async () => {
      try {
        const r = await share({ title: s.name, text: '', files: [{ name: fileName(s, v), type: mimeOf(v.file), bytes: new Uint8Array(await (await blob).arrayBuffer()) }] })
        said.textContent = r === 'cancelled' ? '' : r === 'downloaded' ? `Se ha descargado. Adjunta el archivo en ${label}.` : 'Compartido.'
      } catch (e) { said.textContent = `No se pudo compartir. ${e.message ?? ''}` }
    })
    const down = !isNative && btn(`Descargar ${one}`, async () => {
      try { await ctx.files.save(s, v); said.textContent = author ? 'Descargado.' : `Se ha descargado. Adjunta el archivo en ${label}.` } catch (e) { said.textContent = e.message }
    }, canShare ? 'quiet' : '')
    return [h('div', { class: 'row' }, send, down), said]
  }

  async function hand () {
    if (working) return
    working = true; const { s, id, api } = ctx; const key = taskKey(id, agent, n); const draftKey = 'kraken:texto:' + key
    sub.textContent = critic ? `Pídele su nota para ${theVersion(n)}` : author ? `Prepara la versión ${n + 1}` : `Pídele la versión ${n + 1}`
    body.replaceChildren(h('p', {}, 'Preparando el encargo…'))
    let order
    try {
      order = await api.open(id, agent); mine.add(key)
      if (closed) return
      if (order.version !== n) throw new Error('Este encargo ya no está pendiente.')
    } catch (e) {
      if (closed) return
      working = false
      return body.replaceChildren(h('p', { class: 'error', role: 'alert' }, e.message), btn('Probar otra vez', hand))
    }
    const copied = h('p', { class: 'hint', role: 'status' }); const err = h('p', { class: 'error', role: 'alert', id: 'answer-error' })
    const prompt = h('textarea', { readonly: true, rows: 8, 'aria-label': 'Encargo', value: order.prompt }); const see = h('details', {}, h('summary', {}, author ? 'Ver la lista como texto' : 'Ver el encargo'), prompt)
    const copy = then => async () => {
      if (await copyText(order.prompt).catch(() => false)) { copied.textContent = author ? 'Lista copiada.' : `Encargo copiado. Pégalo en ${label}.`; if (then) openUrl(SITES[agent]) } else {
        see.open = true; prompt.focus(); prompt.select(); copied.textContent = author ? 'No se pudo copiar solo. Copia el texto de abajo.' : `No se pudo copiar solo. Copia el texto de abajo y abre ${label}.`
      }
    }

    const asText = critic || kind === 'text'; const confirm = h('button', { class: 'btn' }, critic ? 'Guardar su nota' : author ? 'Subir esta versión' : kind === 'text' ? 'Usar este texto' : 'Usar este dibujo'); let answer; let input
    if (asText) {
      const count = !critic && h('p', { class: 'hint' }); const tell = () => { if (count) count.textContent = input.value ? `${input.value.length.toLocaleString('es')} caracteres` + (input.value.length > MAX_TEXT ? '. Es muy largo: puede que las IA no lo lean entero.' : '') : '' }
      const set = t => { try { localStorage.setItem(draftKey, t) } catch {} tell() }
      input = h('textarea', { id: 'answer', rows: critic ? 6 : 10, value: localStorage.getItem(draftKey) ?? '', oninput: () => set(input.value), 'aria-describedby': 'answer-error' }); tell()
      const paste = readText && btn('Pegar', async () => {
        try { const t = await readText(); if (t) { input.value = t; set(t); err.textContent = '' } else err.textContent = 'No hay ningún texto copiado.' } catch { err.textContent = 'No se pudo leer lo copiado. Mantén pulsado el cuadro y elige Pegar.'; input.focus() }
      }, 'quiet')
      answer = h('div', { class: 'field-box' }, h('label', { for: 'answer' }, critic ? `Respuesta de ${label}` : 'Texto completo ya corregido'), input, count, paste)
    } else {
      const types = KINDS[kind].types
      picker = filePicker({ types, label: author ? 'Elige el libro corregido' : 'Elige el dibujo', hint: author ? 'PDF, EPUB, Word o texto' : isNative ? `El que te ha dado ${label}` : 'También puedes soltarlo aquí o pegarlo.', wrong: author ? 'Ese archivo no sirve. Usa PDF, EPUB, Word o texto.' : 'La imagen debe ser PNG, JPG o WebP.', onpick: () => { err.textContent = '' } })
      answer = picker.el; input = picker.input
    }
    const deliver = async () => {
      const finish = () => api.complete(order.id, { ...(asText ? { text: input.value } : { file: picker.file }), lease: order.lease, manual: true })
      try { return await finish() } catch (e) {
        if (e.status !== 409) throw e
        // El encargo caducó o lo tomó otro: se retoma una vez sin perder lo escrito.
        const again = await api.open(id, agent)
        if (again.version !== n) throw new Error('Este encargo ya no está pendiente.')
        order = again; return finish()
      }
    }
    const form = h('form', { onsubmit: async e => {
      e.preventDefault(); err.textContent = ''
      if (asText ? !input.value.trim() : !picker.file) { err.textContent = critic ? `Falta la respuesta de ${label}.` : asText ? 'Falta el texto.' : author ? 'Falta el libro corregido.' : 'Falta el dibujo.'; return input.focus() }
      busy(confirm, true, 'Guardando…'); sending = true
      try {
        const next = await deliver()
        localStorage.removeItem(draftKey); mine.del(key)
        if (!closed) ctx.leave()
        ctx.update(next)
      } catch (e) { err.textContent = e.message; busy(confirm, false); sending = false; input.focus() }
    } }, answer, err, confirm)

    if (author) {
      const changes = asked(v); const stop = btn('Terminar con la mejor versión', async () => {
        busy(stop, true, 'Terminando…'); sending = true
        try { await ctx.finish(); if (!closed) ctx.leave() } catch (e) { err.textContent = e.message; busy(stop, false); sending = false }
      }, 'quiet')
      return body.replaceChildren(...(changes.length ? changes : [h('p', {}, 'Nadie pidió cambios concretos.')]),
        h('div', { class: 'row' }, btn('Copiar la lista', copy(false)), ...bring(s).slice(0, 1)), copied, see,
        h('h3', { class: 'part' }, `Cuando lo tengas, sube la versión ${n + 1}`), form, h('p', { class: 'hint' }, '¿No vas a corregirlo ahora? Puedes quedarte con la mejor versión que ya tienes.'), h('div', { class: 'row' }, stop))
    }
    body.replaceChildren(h('ol', { class: 'steps' },
      kind !== 'text' && step(`Lleva ${one} a ${label}`, ...bring(s)),
      step(kind === 'text' ? `Copia el encargo y pégalo en ${label}` : 'Pega allí el encargo', kind === 'text' && h('p', { class: 'hint' }, 'El texto ya va dentro.'), h('div', { class: 'row' }, btn(`Copiar y abrir ${label}`, copy(true)), btn('Solo copiar', copy(false), 'quiet')), copied, see),
      step(critic ? 'Trae su respuesta' : kind === 'text' ? 'Trae el texto nuevo' : 'Trae el dibujo', form)))
  }

  document.body.append(d); show(); d.showModal(); title.focus()
  return {
    agent,
    // Llegan datos nuevos: con un encargo abierto no se toca nada de lo escrito, solo se avisa si ya no hace falta.
    changed () {
      if (closed || sending) return
      if (!working) return show()
      const a = agentState(ctx.s, agent, n, ctx.api.mode)
      if (a.state !== 'turn' && !body.querySelector('.gone')) body.prepend(h('div', { class: 'gone', role: 'alert' }, h('p', {}, author ? 'Este encargo ya está cerrado.' : `${label} ya ha entregado este encargo. No hace falta que lo hagas a mano.`), btn('Ver el resultado', () => { working = false; picker?.close(); picker = null; show() }, 'quiet')))
    },
    close () { closed = true; picker?.close(); d.close(); d.remove() }
  }
}
