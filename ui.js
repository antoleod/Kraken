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
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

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
  h('div', { class: 'heading' }, h('h1', { tabindex: -1 }, title), sub != null && h('p', { class: 'sub' }, sub)))
