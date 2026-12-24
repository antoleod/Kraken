// Recuadro para traer un archivo: elegir, soltar o pegar.
import { fileType } from './core/rules.js'
import { isNative } from './platform.js'
import { h, btn } from './ui.js'

const MAX_FILE = 25 * 1024 * 1024
const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain,.txt,.md', pdf: 'application/pdf,.pdf', epub: 'application/epub+zip,.epub',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
}
const fileIn = data => data?.files?.[0]
const IMAGES = ['png', 'jpg', 'webp']

// Un texto guardado con la codificación antigua de Windows se convierte; así no se rechaza un cuento por sus tildes.
function modern (bytes, name) {
  if (fileType(bytes) || !/\.(txt|md)$/i.test(name ?? '')) return bytes
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextEncoder().encode(new TextDecoder('utf-16le').decode(bytes))
  return bytes.includes(0) ? bytes : new TextEncoder().encode(new TextDecoder('windows-1252').decode(bytes))
}

// types: formatos que valen. onpick(archivo, bytes, tipo). ontext: qué hacer si se pega texto fuera de un campo.
export function filePicker ({ types, label, hint, wrong, onpick, ontext }) {
  let last = 0; let url = null; let file = null
  const input = h('input', { type: 'file', accept: types.map(t => TYPES[t]).join(','), class: 'sr', id: 'pick-' + Math.random().toString(36).slice(2), onchange: () => { if (input.files[0]) take(input.files[0]); input.value = '' } })
  const text = h('span', { class: 'drop-text' }); const img = h('img', { alt: 'Archivo elegido', hidden: true })
  const idle = () => text.replaceChildren(h('strong', {}, label), h('span', {}, hint)); idle()
  const zone = h('label', { class: 'drop', for: input.id }, img, text); const err = h('p', { class: 'error', role: 'alert' })
  const paste = types.includes('png') && !isNative && navigator.clipboard?.read && btn('Pegar imagen', async () => {
    try {
      for (const item of await navigator.clipboard.read()) { const type = item.types.find(t => t.startsWith('image/')); if (type) return take(await item.getType(type)) }
      err.textContent = 'No hay ninguna imagen copiada.'
    } catch { err.textContent = 'No se pudo leer lo copiado. Elige la imagen desde tus archivos.' }
  }, 'quiet')
  function show (u) { if (url) URL.revokeObjectURL(url); url = u; img.hidden = !u; if (u) img.src = u }
  async function take (f) {
    const turn = ++last; err.textContent = ''
    const fail = t => { if (turn === last) err.textContent = t }
    if (f.size > MAX_FILE) return fail('El archivo pesa más de 25 MB. Usa uno más ligero.')
    let bytes
    try { bytes = modern(new Uint8Array(await f.arrayBuffer()), f.name) } catch { return fail('No se pudo leer el archivo.') }
    const type = fileType(bytes); if (!types.includes(type)) return fail(wrong)
    const mimed = new File([bytes], f.name || 'obra', { type: TYPES[type].split(',')[0] }); let u = null
    if (IMAGES.includes(type)) {
      // createImageBitmap rechaza también las imágenes cortadas a medias, que <img> da por buenas.
      try { (await createImageBitmap(mimed)).close(); u = URL.createObjectURL(mimed) } catch { return fail('Esa imagen está dañada y no se puede abrir.') }
    }
    if (turn !== last) { if (u) URL.revokeObjectURL(u); return }
    file = mimed; show(u); if (paste) paste.hidden = true
    zone.classList.add('full'); text.replaceChildren(...(u ? [] : [h('span', { class: 'drop-name' }, mimed.name)]), h('strong', {}, 'Cambiar'))
    onpick?.(mimed, bytes, type)
  }
  const over = on => e => { e.preventDefault(); zone.classList.toggle('over', on) }
  zone.addEventListener('dragover', over(true)); zone.addEventListener('dragleave', over(false))
  zone.addEventListener('drop', e => { over(false)(e); const f = fileIn(e.dataTransfer); if (f) take(f) })
  const onpaste = e => {
    const f = fileIn(e.clipboardData); if (f) { e.preventDefault(); return take(f) }
    if (ontext && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { const t = e.clipboardData?.getData('text/plain'); if (t?.trim()) { e.preventDefault(); ontext(t) } }
  }
  document.addEventListener('paste', onpaste)
  return {
    el: h('div', { class: 'picker' }, input, zone, paste, err), input, take,
    get file () { return file },
    preview: blob => show(URL.createObjectURL(blob)), // primera página de un PDF
    clear () { last++; file = null; show(null); if (paste) paste.hidden = false; zone.classList.remove('full'); err.textContent = ''; idle() },
    close () { last++; document.removeEventListener('paste', onpaste); if (url) URL.revokeObjectURL(url) }
  }
}
