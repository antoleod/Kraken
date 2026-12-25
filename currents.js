// El fondo vivo: un campo de agujas que gira alrededor de la obra, se aparta del contenido y sigue al puntero.
// Las ondas de color dicen qué pasa: salen de la IA que trabaja y estallan desde la obra cuando llega una nota.
import { h, calm } from './ui.js'

const COLORS = ['line', 'gemini', 'muse', 'chatgpt', 'ink']; const LEVELS = 4; const STEP = 30
const SOLID = '.heading, .mark, .btn, .status, .actions > *, .node, .versions, .lead-text, .shelf li, .new, .list-head h2, .still-btn, .error, .tag'
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

const el = h('canvas', { class: 'currents', 'aria-hidden': 'true' }); const g = el.getContext('2d')
let needles = []; let W = 0; let H = 0; let scene = {}; let work = null; let sources = []; let pulses = []; let palette = []
let raf = 0; let last = 0; let measured = 0; const mouse = { x: 0, y: 0, on: 0, to: 0 }

function colors () { const s = getComputedStyle(document.documentElement); palette = COLORS.map(c => s.getPropertyValue(`--${c}`).trim()) }
function resize () {
  const dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight
  el.width = W * dpr; el.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = 'round'
  needles = []; const ox = (W % STEP) / 2; const oy = (H % STEP) / 2
  for (let y = oy; y <= H; y += STEP) for (let x = ox; x <= W; x += STEP) needles.push({ x, y, a: 0, room: 0, to: 0 })
  measure(true)
}
const box = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
// Dónde hay sitio: las agujas se recogen cerca del texto y del marcador de notas.
function measure (now) {
  measured = performance.now()
  const solid = [...document.querySelectorAll(SOLID)].map(e => ({ ...box(e), pad: 12 })).filter(r => r.w && r.h && r.y < H && r.y + r.h > 0)
  work = scene.work?.isConnected ? box(scene.work) : null
  if (work) solid.push({ ...work, pad: scene.pad?.() ?? 34 })
  sources = work ? (scene.nodes?.() ?? []).filter(n => n.state === 'auto').map(n => { const r = box(n.el); return { x: r.x + r.w / 2, y: r.y + r.h / 2, c: COLORS.indexOf(n.id) } }) : []
  for (const n of needles) {
    let d = 1e4
    for (const r of solid) { const dx = Math.max(r.x - n.x, 0, n.x - r.x - r.w); const dy = Math.max(r.y - n.y, 0, n.y - r.y - r.h); d = Math.min(d, Math.hypot(dx, dy) - r.pad) }
    n.to = smooth(d / 34); if (now) n.room = n.to
  }
}

function paint (ms) {
  const t = ms / 1000; const batch = Array.from({ length: COLORS.length * LEVELS }, () => [])
  const cx = work ? work.x + work.w / 2 : W / 2; const cy = work ? work.y + work.h / 2 : H / 2
  pulses = pulses.filter(p => t - p.t < 1.9)
  for (const n of needles) {
    n.room += (n.to - n.room) * 0.12; if (n.room < 0.03) continue
    const dx = n.x - cx; const dy = n.y - cy; const dist = Math.hypot(dx, dy)
    const swell = 0.5 + 0.5 * Math.sin(n.x * 0.007 + n.y * 0.011 - t * 0.9 + Math.sin(n.y * 0.006 + t * 0.35) * 1.6)
    let angle = work ? Math.atan2(dy, dx) + Math.PI / 2 + 0.55 * Math.sin(dist * 0.012 - t * 0.7) : 0.9 * Math.sin(n.x * 0.004 + t * 0.3) + 0.8 * Math.cos(n.y * 0.006 - t * 0.24)
    let force = 0.12 + 0.3 * swell * swell; let c = 0
    if (work && swell > 0.62 && dist < Math.max(work.w, work.h) * 1.25) { c = dx < 0 ? 1 : 2; force *= 0.95 }
    for (const s of sources) {
      const d = Math.hypot(n.x - s.x, n.y - s.y); const wave = Math.max(0, Math.sin(d * 0.034 - t * 4.2)) ** 2 * smooth(1 - d / 420)
      if (wave > force) { force = wave; c = s.c; angle = Math.atan2(n.y - s.y, n.x - s.x) }
    }
    for (const p of pulses) {
      const age = t - p.t; const ring = Math.max(0, 1 - Math.abs(dist - 90 - age * 520) / 95) * (1 - age / 1.9)
      if (ring > force * 0.8) { force = Math.max(force, ring); c = p.c; angle = Math.atan2(dy, dx) }
    }
    if (mouse.on > 0.02) {
      const mx = mouse.x - n.x; const my = mouse.y - n.y; const near = smooth(1 - Math.hypot(mx, my) / 190) * mouse.on
      if (near) { let turn = Math.atan2(my, mx) - angle; turn = Math.atan2(Math.sin(2 * turn), Math.cos(2 * turn)) / 2; angle += turn * near; force = Math.max(force, near * 0.8); if (!c && near > 0.35) c = 4 }
    }
    const len = (1.5 + force * 11) * n.room; const ux = Math.cos(angle) * len; const uy = Math.sin(angle) * len
    batch[c * LEVELS + Math.min(LEVELS - 1, Math.floor(force * n.room * LEVELS))].push(n.x - ux, n.y - uy, n.x + ux, n.y + uy)
  }
  g.clearRect(0, 0, W, H)
  batch.forEach((b, i) => {
    if (!b.length) return
    const level = i % LEVELS; g.strokeStyle = palette[Math.floor(i / LEVELS)]; g.globalAlpha = 0.45 + level * 0.16; g.lineWidth = 1.2 + level * 0.3
    g.beginPath(); for (let k = 0; k < b.length; k += 4) { g.moveTo(b[k], b[k + 1]); g.lineTo(b[k + 2], b[k + 3]) } g.stroke()
  })
}
function frame (ms) {
  raf = 0; if (document.hidden) return
  if (calm()) { measure(true); return paint(9000) }
  raf = requestAnimationFrame(frame)
  if (ms - last < 15) return
  last = ms; mouse.on += (mouse.to - mouse.on) * 0.1
  if (ms - measured > 180) measure()
  paint(ms)
}
const wake = () => { if (!raf) raf = requestAnimationFrame(frame) }

export const currents = {
  start () {
    document.body.prepend(el); colors(); resize()
    addEventListener('resize', () => { resize(); wake() })
    addEventListener('scroll', () => { measure(); wake() }, { passive: true })
    addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.to = 1 }, { passive: true })
    addEventListener('pointerdown', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.to = mouse.on = 1 }, { passive: true })
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') mouse.to = 0 }); addEventListener('pointercancel', () => { mouse.to = 0 })
    document.documentElement.addEventListener('pointerleave', () => { mouse.to = 0 })
    document.addEventListener('visibilitychange', wake)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { colors(); wake() })
    wake()
  },
  // work: elemento de la obra; nodes(): [{ id, el, state }]; pad(): cuánto ocupa el marcador alrededor.
  scene (next = {}) { scene = next; measure(); wake() },
  pulse (agent) { if (!calm()) pulses.push({ t: performance.now() / 1000, c: Math.max(0, COLORS.indexOf(agent)) }) },
  wake
}
