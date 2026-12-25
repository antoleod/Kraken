// Pantalla de una obra: la obra en el centro, el campo de notas alrededor y una lectura por IA.
import { AGENTS, CRITICS, artistOf } from './core/rules.js'
import { report } from './core/engine.js'
import { mimeOf } from './api.js'
import { share } from './platform.js'
import { Field } from './field.js'
import { currents } from './currents.js'
import { Files, describe, fileName, fill, viewer } from './work.js'
import { agentState, statusLine } from './state.js'
import { agentPanel } from './panel.js'
import { h, btn, busy, header, num, signed, theVersion, versionName, safeName, count } from './ui.js'

export async function sessionScreen (api, id, save) {
  let s = await api.get(id)
  const files = new Files(api.file); files.save = save
  let pick = null; let timer = 0; let closed = false; let panel = null; let pushed = false; let asking = ''; let actionKey = ''; let filled = null
  const cut = t => { const max = innerWidth < 820 ? 72 : 125; return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t }
  const shown = () => pick ?? s.best ?? s.versions.length - 1

  const field = new Field()
  const frame = h('button', { type: 'button', class: `frame ${s.kind}`, onclick: () => openAgent('ver') })
  const nodes = [...CRITICS, artistOf(s)].map(agent => {
    const side = AGENTS[agent].role !== 'critic' ? 0 : CRITICS.indexOf(agent) % 2 ? 1 : -1
    return { id: agent, side, el: h('button', { type: 'button', 'data-agent': agent, onclick: () => openAgent(agent) }) }
  })
  const status = h('p', { class: 'status', role: 'status' }); const net = h('p', { class: 'error', role: 'alert' })
  const actions = h('div', { class: 'actions' }); const strip = h('div', { class: 'versions', role: 'group', 'aria-label': 'Versiones' })
  const stage = h('div', { class: 'stage' }, field.el, frame, nodes.map(n => n.el)); const top = header(s.name, describe(s), '#/')
  const el = h('main', { class: 'page session' }, top, h('div', { class: 'now' }, status, actions, net), stage, strip)

  function openAgent (agent) { pushed = true; location.hash = `#/s/${id}/${agent}` }

  function paint () {
    const v = s.versions[shown()]; const line = statusLine(s, api.mode)
    if (status.textContent !== line) status.textContent = line
    status.className = 'status ' + s.status
    if (filled !== v.file) {
      frame.classList.toggle('settled', filled != null) // al entrar, la obra ya llega viajando desde la lista
      filled = v.file
      fill(frame, s, v, files).then(info => { if (closed || filled !== v.file) return; if (info.pages) top.querySelector('.sub').textContent = describe(s, info.pages); draw() })
    }
    frame.setAttribute('aria-label', s.kind === 'text' ? `Leer ${theVersion(v.n)}` : `Abrir ${theVersion(v.n)}`)
    for (const n of nodes) {
      const a = agentState(s, n.id, v.n, api.mode); const before = s.versions[v.n - 1]?.reviews[n.id]
      const key = JSON.stringify([a, v.n, before?.score]); if (n.key === key) continue
      const fresh = n.key != null && n.version === v.n && !n.score && a.review; n.version = v.n
      n.key = key; n.state = a.state; n.score = a.review?.score ?? null
      n.el.className = `node ${['left', 'maker', 'right'][n.side + 1]} ${a.state}`
      const todo = n.id === 'autor' ? 'Corrige el libro' : n.side ? 'Pídele su nota' : s.kind === 'text' ? 'Pídele el texto' : 'Pídele el dibujo'
      const change = a.review && before ? a.review.score - before.score : null
      const mark = h('b', {}, a.review ? num(a.review.score) : '')
      n.el.replaceChildren(h('span', { class: `who ${n.id}` }, AGENTS[n.id].label),
        ...(a.review ? [h('span', { class: 'score' }, mark, h('span', {}, '/10'), change != null && h('span', { class: 'delta', title: 'Respecto a la versión anterior' }, change ? signed(change) : 'igual'))]
          : a.state === 'turn' ? [h('span', { class: 'big' }, 'Te toca')] : a.state === 'auto' ? [h('span', { class: 'big' }, 'Trabajando…')] : []),
        h('span', { class: 'phrase' }, a.state === 'turn' ? todo : a.review ? cut(a.review.phrase) || 'Ver la crítica' : a.text ?? ''))
      if (a.review) count(mark, before?.score ?? 0, a.review.score)
      if (fresh) currents.pulse(n.id)
    }
    paintActions(); paintStrip(v); draw()
  }

  function paintStrip (v) {
    const focus = strip.contains(document.activeElement) ? document.activeElement.dataset.n : null
    strip.replaceChildren(...s.versions.map(x => {
      const count = Object.keys(x.reviews).length; const full = count === CRITICS.length; const old = s.versions[x.n - 1]?.average
      return h('button', { type: 'button', 'data-n': x.n, 'aria-pressed': String(x.n === v.n), onclick: () => { pick = x.n; paint() } },
        h('span', { class: 'v-name' }, versionName(x.n)),
        h('span', { class: 'v-avg' }, full && h('b', {}, num(x.average)), full && old != null && h('span', { class: 'delta' }, x.average === old ? 'igual' : signed(x.average - old)),
          h('span', { class: 'v-note' }, full ? 'de media' : count ? `${count} de ${CRITICS.length} notas` : 'Sin notas'), x.n === s.best && h('span', { class: 'win' }, 'La mejor')))
    }))
    if (focus != null) strip.querySelector(`[data-n="${focus}"]`)?.focus()
  }

  function paintActions () {
    const v = s.versions[shown()]; const diff = s.kind === 'text' && v.n > 0
    const key = JSON.stringify([s.status, s.saved, s.saveError, s.canFinish, asking, diff]); if (key === actionKey) return
    actionKey = key
    const hadFocus = actions.contains(document.activeElement); const out = []
    const run = (text, doing, fn, kind) => { const b = btn(text, async () => {
      busy(b, true, doing); net.textContent = ''
      try { s = await fn() } catch (e) { net.textContent = e.message }
      actionKey = ''; if (!closed) { paint(); poll() }
    }, kind); return b }
    if (s.status === 'failed') out.push(run('Reintentar', 'Reintentando…', () => api.retry(id)))
    if (s.status === 'done') {
      if (s.saved) out.push(h('p', { class: 'saved' }, 'Guardada en Drive'), btn('Compartir', shareFinal, 'quiet'))
      else if (api.mode === 'server') out.push(h('p', { class: 'error' }, `No se guardó en Drive. ${s.saveError ?? ''}`), run('Reintentar en Drive', 'Reintentando…', () => api.retry(id)), btn('Compartir', shareFinal, 'quiet'))
      else if (!asking) out.push(btn('Guardar en Drive', shareFinal))
      else {
        out.push(h('p', { class: 'ask', role: 'status' }, asking), btn('Sí, ya está', async () => {
          net.textContent = ''
          try { s = await api.markSaved(id); asking = '' } catch (e) { net.textContent = e.message }
          if (!closed) paintActions()
        }), btn('Todavía no', () => { asking = ''; paintActions() }, 'quiet'))
      }
    }
    if (s.canFinish) out.push(run('Terminar con la mejor versión', 'Terminando…', () => api.finish(id), 'quiet'))
    if (diff) out.push(btn('Ver cambios', () => openAgent('cambios'), 'quiet'))
    actions.replaceChildren(...out); if (hadFocus) actions.querySelector('button')?.focus()
  }

  async function shareFinal (e) {
    const button = e.currentTarget; const v = s.versions[s.best]; net.textContent = ''; button.disabled = true
    try {
      const result = await share({ title: s.name, text: `${s.name}: ${versionName(v.n)}`, files: [
        { name: fileName(s, v, 'final'), type: mimeOf(v.file), bytes: new Uint8Array(await (await files.blob(id, v)).arrayBuffer()) },
        { name: `${safeName(s.name)}-criticas.txt`, type: 'text/plain', bytes: new TextEncoder().encode(report(s)) }] })
      // Ningún resultado demuestra que llegó a Drive (en Android 'cancelled' puede salir aunque se enviara): lo confirma la persona.
      if (api.mode === 'local' && !s.saved) asking = (result === 'downloaded' ? 'Se ha descargado con sus críticas. Súbela a tu Drive. ' : '') + '¿Se guardó en Drive?'
    } catch (e) { net.textContent = `No se pudo compartir. ${e.message ?? ''}` }
    button.disabled = false; if (!closed) paintActions()
  }

  const rect = e => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight })
  function draw () {
    field.draw({
      work: rect(frame), shown: shown(), small: stage.clientWidth < 760,
      versions: s.versions.map(v => ({ n: v.n, scores: Object.fromEntries(Object.entries(v.reviews).map(([a, r]) => [a, r.score])) })),
      nodes: nodes.map(n => ({ id: n.id, side: n.side, state: n.state, score: n.score, rect: rect(n.el) }))
    })
  }
  const ro = new ResizeObserver(draw)
  const pad = () => (stage.clientWidth < 760 ? 26 : 34) + s.versions.length * 9

  function update (next) {
    if (JSON.stringify(next) === JSON.stringify(s)) return
    if (next.versions.length > s.versions.length) currents.pulse(artistOf(s))
    if (next.versions.length !== s.versions.length || next.status !== s.status) pick = null
    s = next; el.style.setProperty('--n', s.versions.length); paint(); panel?.changed()
  }
  function poll () {
    clearTimeout(timer)
    if (closed || api.mode !== 'server' || s.status !== 'running') return
    timer = setTimeout(async () => {
      try { const next = await api.get(id); if (closed) return; net.textContent = ''; update(next) } catch (e) { if (!closed) net.textContent = `${e.message} Vuelvo a probar en unos segundos.` }
      poll()
    }, 3000)
  }

  const leave = () => { if (pushed) { pushed = false; history.back() } else location.replace(`#/s/${id}`) }
  const ctx = {
    get s () { return s }, id, api, files, shown, leave, update: next => { update(next); poll() },
    async finish () { ctx.update(await api.finish(id)) }
  }
  return {
    el, id,
    ready () { el.style.setProperty('--n', s.versions.length); paint(); for (const e of [stage, frame, ...nodes.map(n => n.el)]) ro.observe(e); currents.scene({ work: frame, nodes: () => nodes, pad }); poll() },
    panel (what) {
      if (panel?.agent === what) return
      if (panel) { const old = panel.agent; panel.close(); panel = null; if (!what) (nodes.find(n => n.id === old)?.el ?? frame).focus() }
      if (what === 'ver' || what === 'cambios') panel = viewer(s, s.versions[shown()], files, what, leave, m => location.replace(`#/s/${id}/${m}`))
      else if (nodes.some(n => n.id === what)) panel = agentPanel(ctx, what)
      else pushed = false
    },
    close () { closed = true; clearTimeout(timer); ro.disconnect(); panel?.close(); files.close() }
  }
}
