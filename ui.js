// Piezas pequeñas que usan todas las pantallas. Los datos entran siempre como texto, nunca como HTML.
export const root = document.getElementById('app')
export function h (tag, props, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'class') e.className = v
    else if (k === 'value') e.value = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e
}
const NS = 'http://www.w3.org/2000/svg'
export function svg (tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag)
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k])
  e.append(...kids); return e
}
export const btn = (text, onclick, kind = '') => h('button', { type: 'button', class: `btn ${kind}`, onclick }, text)
export const num = n => String(n).replace('.', ',')
export const signed = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + num(Math.abs(Math.round(n * 10) / 10))
export const and = list => new Intl.ListFormat('es', { type: 'conjunction' }).format(list)
export const versionName = n => n === 0 ? 'Original' : `Versión ${n}`
export const theVersion = n => n === 0 ? 'la original' : `la versión ${n}`
export const safeName = s => s.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/[. ]+$/, '').trim() || 'obra'
export const ext = v => v.file.split('.').pop()
// Quieto: lo elige la persona con el botón de arriba; si no ha elegido, manda el ajuste de su aparato.
const STILL = 'kraken:quieto'
const chosen = () => { try { return localStorage.getItem(STILL) } catch { return null } }
export const calm = () => document.documentElement.classList.contains('still')
export function setStill (on, keep) { document.documentElement.classList.toggle('still', on); if (keep) try { localStorage.setItem(STILL, on ? '1' : '0') } catch {} }
setStill(chosen() ? chosen() === '1' : matchMedia('(prefers-reduced-motion: reduce)').matches)
// Una nota nueva sube hasta su valor a la vez que su trazo.
export function count (el, from, to) {
  if (calm()) return
  const start = performance.now()
  const tick = now => { const k = Math.min(1, (now - start) / 900); const v = from + (to - from) * (1 - (1 - k) ** 3); el.textContent = num(k < 1 ? v.toFixed(1) : to); if (k < 1 && el.isConnected) requestAnimationFrame(tick) }
  el.textContent = num(from.toFixed(1)); requestAnimationFrame(tick)
}

export function busy (button, on, text) {
  button.disabled = on
  if (on) { button.dataset.text = button.textContent; button.textContent = text } else if (button.dataset.text) button.textContent = button.dataset.text
}
export function mark () { // el símbolo de Kraken: la obra y dos trazos que la rodean
  return svg('svg', { viewBox: '0 0 40 40', class: 'mark', 'aria-hidden': 'true' },
    svg('rect', { x: 13, y: 11, width: 14, height: 18, class: 'm-work' }),
    svg('path', { d: 'M20 36H7V4H16', class: 'm-a' }), svg('path', { d: 'M20 36H33V11', class: 'm-b' }))
}
export const header = (title, sub, back) => h('header', { class: 'top' },
  back ? h('a', { class: 'back', href: back, 'aria-label': 'Volver a tus obras' }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M15 4 7 12l8 8' }))) : mark(),
  h('div', { class: 'heading' }, h('h1', { tabindex: -1 }, title), sub != null && h('p', { class: 'sub' }, sub)), stillButton())
function stillButton () {
  const icon = svg('path'); const b = h('button', { type: 'button', class: 'still-btn', onclick: () => { setStill(!calm(), true); show(); dispatchEvent(new Event('kraken:quieto')) } }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, icon))
  const show = () => { icon.setAttribute('d', calm() ? 'M8 5.5v13l10-6.5Z' : 'M8 6v12M16 6v12'); b.setAttribute('aria-label', calm() ? 'Activar el movimiento' : 'Parar el movimiento'); b.title = b.getAttribute('aria-label') }
  show(); return b
}
