// Comparación de dos textos por palabras. Coste acotado: busca palabras únicas que sirvan de ancla y solo compara a fondo huecos pequeños.
const words = t => t.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []
const SMALL = 200_000

export function diffText (before, after) {
  const a = words(before); const b = words(after); const out = []
  const push = (op, list) => { if (!list.length) return; const last = out.at(-1); if (last?.op === op) last.text += list.join(''); else out.push({ op, text: list.join('') }) }
  const stack = [[0, a.length, 0, b.length]]
  while (stack.length) {
    let [a0, a1, b0, b1, same] = stack.pop()
    if (same) { push('=', a.slice(a0, a1)); continue }
    let k = 0
    while (a0 + k < a1 && b0 + k < b1 && a[a0 + k] === b[b0 + k]) k++
    push('=', a.slice(a0, a0 + k)); a0 += k; b0 += k; k = 0
    while (a1 - k > a0 && b1 - k > b0 && a[a1 - 1 - k] === b[b1 - 1 - k]) k++
    if (k) { stack.push([a1 - k, a1, 0, 0, true]); a1 -= k; b1 -= k }
    if (a0 === a1 || b0 === b1) { push('-', a.slice(a0, a1)); push('+', b.slice(b0, b1)); continue }
    if ((a1 - a0) * (b1 - b0) <= SMALL) { small(a.slice(a0, a1), b.slice(b0, b1), push); continue }
    const pins = anchors(a, a0, a1, b, b0, b1)
    if (!pins.length) { push('-', a.slice(a0, a1)); push('+', b.slice(b0, b1)); continue }
    const parts = []; let x = a0; let y = b0
    for (const [i, j] of pins) { parts.push([x, i, y, j], [i, i + 1, 0, 0, true]); x = i + 1; y = j + 1 }
    parts.push([x, a1, y, b1]); stack.push(...parts.reverse())
  }
  return tidy(out)
}

// Palabras que salen una sola vez en cada lado, en el mismo orden (la subsecuencia creciente más larga).
function anchors (a, a0, a1, b, b0, b1) {
  const seen = new Map()
  const count = (list, from, to, side) => { for (let i = from; i < to; i++) { if (list[i].length < 3 || !list[i].trim()) continue; const s = seen.get(list[i]) ?? [0, 0, 0, 0]; s[side]++; s[side + 2] = i; seen.set(list[i], s) } }
  count(a, a0, a1, 0); count(b, b0, b1, 1)
  const pairs = [...seen.values()].filter(s => s[0] === 1 && s[1] === 1).map(s => [s[2], s[3]]).sort((p, q) => p[0] - q[0])
  const tops = []; const prev = new Array(pairs.length)
  pairs.forEach((p, i) => {
    let lo = 0; let hi = tops.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (pairs[tops[m]][1] < p[1]) lo = m + 1; else hi = m }
    prev[i] = lo ? tops[lo - 1] : -1; tops[lo] = i
  })
  const res = []; for (let i = tops.at(-1) ?? -1; i >= 0; i = prev[i]) res.push(pairs[i])
  return res.reverse()
}

function small (a, b, push) {
  const w = b.length + 1; const t = new Uint32Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1])
  let i = 0; let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('=', [a[i]]); i++; j++ } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) push('-', [a[i++]]); else push('+', [b[j++]])
  }
  push('-', a.slice(i)); push('+', b.slice(j))
}

// Une cambios separados solo por un espacio y pone siempre lo quitado antes que lo añadido, para que se lea de corrido.
function tidy (parts) {
  const out = []; let del = ''; let add = ''
  const flush = () => { if (del) out.push({ op: '-', text: del }); if (add) out.push({ op: '+', text: add }); del = add = '' }
  parts.forEach((p, i) => {
    if (p.op === '-') del += p.text
    else if (p.op === '+') add += p.text
    else if ((del || add) && /^[^\S\n]+$/.test(p.text) && parts[i + 1]) { del += p.text; add += p.text } else { flush(); out.push(p) }
  })
  flush(); return out.filter(p => p.text)
}
