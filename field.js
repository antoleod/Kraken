// El campo: alrededor de la obra hay una pista por versión. La mitad izquierda es de una IA crítica y la derecha de la otra.
// Cada trazo sale de la base y recorre su mitad en proporción a la nota: con dos dieces, el contorno se cierra arriba.
import { svg } from './ui.js'
import { CRITICS } from './core/rules.js'

// Media vuelta de la base al techo, con las esquinas redondeadas. side: -1 izquierda, 1 derecha.
function geometry ({ x, y, w, h }, off, side) {
  const cx = x + w / 2; const r = 2 + off * 0.45; const X = side < 0 ? x - off : x + w + off; const top = y - off; const bottom = y + h + off
  const s = side < 0 ? 1 : 0; const legs = [w / 2 + off - r, Math.PI * r / 2, h + 2 * off - 2 * r, Math.PI * r / 2, w / 2 + off - r]
  const total = legs.reduce((a, b) => a + b)
  return {
    d: `M${cx} ${bottom}H${X - side * r}A${r} ${r} 0 0 ${s} ${X} ${bottom - r}V${top + r}A${r} ${r} 0 0 ${s} ${X - side * r} ${top}H${cx}`,
    at (t) { // punto y dirección hacia fuera
      let d = Math.min(1, Math.max(0, t)) * total; let i = 0
      while (i < 4 && d > legs[i]) d -= legs[i++]
      if (i === 0) return { x: cx + side * d, y: bottom, nx: 0, ny: 1 }
      if (i === 2) return { x: X, y: bottom - r - d, nx: side, ny: 0 }
      if (i === 4) return { x: X - side * (r + d), y: top, nx: 0, ny: -1 }
      const a = d / r; const low = i === 1; const nx = side * (low ? Math.sin(a) : Math.cos(a)); const ny = low ? Math.cos(a) : -Math.sin(a)
      return { x: X - side * r + nx * r, y: (low ? bottom - r : top + r) + ny * r, nx, ny }
    }
  }
}
const f = n => Math.round(n * 10) / 10

export class Field {
  #els = new Map()
  constructor () { this.el = svg('svg', { class: 'field', 'aria-hidden': 'true' }) }

  #put (key, tag, attrs, text) {
    let e = this.#els.get(key)
    if (!e) { e = svg(tag, attrs); this.#els.set(key, e) } else for (const k in attrs) if (e.getAttribute(k) !== String(attrs[k])) e.setAttribute(k, attrs[k])
    if (text != null) e.textContent = text
    this.#used.push(key); return e
  }

  #used = []

  // work: hueco de la obra; versions: [{ n, scores }]; nodes: [{ id, side: -1 | 0 | 1, rect, state, score }]
  draw ({ work, versions, shown, nodes, small }) {
    const W = this.el.clientWidth; const H = this.el.clientHeight; if (!W || !H || !work.w) return
    this.el.setAttribute('viewBox', `0 0 ${W} ${H}`); this.#used = []
    const order = []; const gap = small ? 9 : 14; const step = small ? 8 : 10; const last = gap + (versions.length - 1) * step
    const put = (...a) => order.push(this.#put(...a))
    for (const [i, agent] of CRITICS.entries()) {
      const side = i % 2 ? 1 : -1; const node = nodes.find(n => n.id === agent)
      const outer = geometry(work, last, side)
      for (let t = 0; t <= 10; t++) {
        if (t === 10 && i) continue
        const p = outer.at(t / 10); const a = 6; const b = t % 5 ? 10 : 15
        if (t) put(`t${i}${t}`, 'path', { class: 'tick', d: `M${f(p.x + p.nx * a)} ${f(p.y + p.ny * a)}L${f(p.x + p.nx * b)} ${f(p.y + p.ny * b)}` })
        const near = nodes.some(n => n.score > 9.2) // la conexión pasa por ahí: el rótulo estorbaría
        if (t === 10 && !near) put('ten', 'text', { class: 'ten', x: f(p.x), y: f(p.y - 20) }, '10')
      }
      versions.forEach((v, k) => {
        const g = geometry(work, gap + k * step, side); const on = v.n === shown; const score = v.scores[agent]
        put(`b${i}${v.n}`, 'path', { class: 'track' + (on && score == null ? ' open' : ''), d: g.d, pathLength: 10 })
        if (on && node.state === 'auto') put(`w${i}`, 'path', { class: `run ${agent}`, d: g.d, pathLength: 10 })
        const key = `a${i}${v.n}`; const born = !this.#els.has(key)
        const arc = this.#put(key, 'path', { class: `arc ${agent}${on ? ' on' : ''}`, d: g.d, pathLength: 10, ...(born && { 'stroke-dasharray': '0 20' }) }); order.push(arc)
        if (born) { arc.getBoundingClientRect(); requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dasharray', `${arc.dataset.v} 20`))) } else arc.setAttribute('stroke-dasharray', `${score ?? 0} 20`)
        arc.dataset.v = score ?? 0
        if (!on) return
        // Conexión: de la punta del trazo a la lectura de esa IA. Sin nota, sale del medio de la pista vacía.
        const p = g.at(score == null ? 0.5 : score / 10); const r = node.rect; const pad = 12
        const X = small ? (side < 0 ? r.x + 1 : r.x + r.w - 1) : side < 0 ? r.x + r.w + pad : r.x - pad
        const vertical = Math.abs(p.ny) > 0.5; const lift = last - (gap + k * step) + (small ? 18 : 24)
        const Y = vertical ? p.y + Math.sign(p.ny) * lift : p.y
        const end = small || Y < r.y - pad ? r.y - (small ? 8 : pad) : Y > r.y + r.h + pad ? r.y + r.h + pad : null
        const cls = `lead ${agent} ${node.state}`
        // Si la lectura queda a la altura de la punta, basta una línea recta.
        put(`l${i}`, 'path', { class: cls, d: `M${f(p.x)} ${f(p.y)}V${f(Y)}H${f(X)}${end == null ? '' : `V${f(end)}`}` })
        put(`d${i}`, 'circle', { class: `tip ${agent} ${node.state}`, cx: f(p.x), cy: f(p.y), r: small ? 4.5 : 5.5 })
      })
    }
    // Quien hace la versión nueva entra por la base, donde empieza todo.
    const maker = nodes.find(n => n.side === 0); const cx = work.x + work.w / 2; const base = work.y + work.h + last
    if (maker) {
      put('m', 'path', { class: `lead ${maker.id} ${maker.state}`, d: `M${f(cx)} ${f(base + 5)}V${f(maker.rect.y - 8)}` })
      put('md', 'path', { class: `lead ${maker.id} ${maker.state}`, d: `M${f(cx - 5)} ${f(base + 12)}L${f(cx)} ${f(base + 5)}L${f(cx + 5)} ${f(base + 12)}` })
    }
    for (const k of this.#els.keys()) if (!this.#used.includes(k)) this.#els.delete(k)
    order.sort((a, b) => a.classList.contains('on') - b.classList.contains('on') || a.classList.contains('tip') - b.classList.contains('tip'))
    if (order.length !== this.el.childNodes.length || order.some((e, i) => this.el.childNodes[i] !== e)) this.el.replaceChildren(...order)
  }
}

// Versión pequeña para la lista: el mismo dibujo, sin lecturas.
export function miniField (work, box, scores) {
  const el = svg('svg', { class: 'field mini', viewBox: `0 0 ${box.w} ${box.h}`, 'aria-hidden': 'true' })
  CRITICS.forEach((agent, i) => {
    const g = geometry(work, 7, i % 2 ? 1 : -1)
    el.append(svg('path', { class: 'track', d: g.d }))
    if (scores[agent] != null) el.append(svg('path', { class: `arc on ${agent}`, d: g.d, pathLength: 10, 'stroke-dasharray': `${scores[agent]} 20` }))
  })
  return el
}
