// La portada enseña cómo funciona: una obra de ejemplo recibe notas, se rehace y sube. Es un dibujo propio, no una obra real.
import { AGENTS, CRITICS } from './core/rules.js'
import { Field } from './field.js'
import { currents } from './currents.js'
import { h, svg, num, signed, count, calm } from './ui.js'

const NOTES = [
  { gemini: [6, 'El horizonte está torcido.'], muse: [6.5, 'La vela se pierde en el fondo.'] },
  { gemini: [8.5, 'Ahora el barco manda.'], muse: [9, 'Se entiende de un vistazo.'] }
]
const shape = (cls, tag, at) => svg('g', { class: cls }, svg(tag, at))
const picture = () => svg('svg', { class: 'art', viewBox: '0 0 80 100', preserveAspectRatio: 'xMidYMid slice' },
  svg('rect', { class: 'a-sky', width: 80, height: 100 }), shape('a-sun', 'circle', { cx: 54, cy: 34, r: 15 }),
  shape('a-sea far', 'path', { d: 'M-20 62H100V120H-20Z' }),
  svg('g', { class: 'a-boat' }, svg('path', { class: 'a-sail', d: 'M37 24V66H12Z' }), svg('path', { class: 'a-jib', d: 'M41 34 56 66H41Z' }), svg('path', { class: 'a-hull', d: 'M10 70H62L54 80H19Z' })),
  shape('a-sea near', 'path', { d: 'M-20 77H100V120H-20Z' }))

export function demo () {
  const field = new Field(); const art = picture(); const frame = h('div', { class: 'frame' }, art, h('span', { class: 'tag' }, 'Ejemplo'))
  const nodes = [...CRITICS, 'chatgpt'].map((id, i) => ({ id, side: i === 2 ? 0 : i ? 1 : -1, state: 'idle', score: null, el: h('div', { class: 'node' }) }))
  const stage = h('div', { class: 'stage demo', 'aria-hidden': 'true' }, field.el, frame, nodes.map(n => n.el))
  let versions = [{ n: 0, scores: {} }]; const timers = new Set(); let closed = false
  const rect = e => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight })
  const draw = () => field.draw({ work: rect(frame), versions, shown: versions.length - 1, small: stage.clientWidth < 760, nodes: nodes.map(n => ({ ...n, rect: rect(n.el) })) })
  const wait = ms => new Promise(resolve => { const t = setTimeout(() => { timers.delete(t); resolve() }, ms); timers.add(t) })

  function show (n, state, note, old) {
    n.state = state; n.score = note?.[0] ?? null; n.el.className = `node ${['left', 'maker', 'right'][n.side + 1]} ${state}`
    const b = h('b', {}, note ? num(note[0]) : '')
    n.el.replaceChildren(h('span', { class: `who ${n.id}` }, AGENTS[n.id].label),
      note ? h('span', { class: 'score' }, b, h('span', {}, '/10'), old && h('span', { class: 'delta' }, signed(note[0] - old))) : h('span', { class: 'score' }, h('b', { class: 'none' }, n.side ? '··' : '')),
      h('span', { class: 'phrase' }, note?.[1] ?? { auto: n.side ? 'Mirando la obra…' : 'Haciendo la versión nueva…', idle: n.side ? '' : 'Aplica los cambios', made: 'Versión 1 lista' }[state] ?? ''))
    if (note) { count(b, old ?? 0, note[0]); currents.pulse(n.id) }
  }
  const [gemini, muse, maker] = nodes
  function set (k) { versions = NOTES.slice(0, k + 1).map((v, n) => ({ n, scores: Object.fromEntries(CRITICS.map(c => [c, v[c][0]])) })); art.classList.toggle('better', k > 0); stage.style.setProperty('--n', 2) }
  function still () { set(1); show(gemini, 'scored', NOTES[1].gemini, 6); show(muse, 'scored', NOTES[1].muse, 6.5); show(maker, 'made'); draw() }

  async function play () {
    if (calm()) return still()
    for (let turn = 0; !closed; turn++) {
      set(0); versions = [{ n: 0, scores: {} }]; show(maker, 'idle'); show(gemini, 'auto'); show(muse, 'auto'); draw(); await wait(2600); if (closed) return
      for (const k of [0, 1]) {
        if (k) {
          show(maker, 'auto'); draw(); await wait(2600); if (closed) return
          art.classList.add('better'); show(maker, 'made'); currents.pulse('chatgpt'); versions.push({ n: 1, scores: {} }); await wait(900); if (closed) return
          show(gemini, 'auto'); show(muse, 'auto'); draw(); await wait(2400); if (closed) return
        }
        for (const n of [gemini, muse]) { versions[k].scores[n.id] = NOTES[k][n.id][0]; show(n, 'scored', NOTES[k][n.id], k ? NOTES[0][n.id][0] : null); draw(); await wait(1100); if (closed) return }
        await wait(k ? 5200 : 1200); if (closed) return
      }
    }
  }
  const ro = new ResizeObserver(draw); const stop = () => { closed = true; for (const t of timers) clearTimeout(t); timers.clear() }
  return {
    el: stage,
    ready () { closed = false; for (const e of [stage, frame, ...nodes.map(n => n.el)]) ro.observe(e); currents.scene({ work: frame, nodes: () => nodes, pad: () => 46 }); play() },
    restart () { stop(); setTimeout(() => { closed = false; play() }) },
    close () { stop(); ro.disconnect() }
  }
}
