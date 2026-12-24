// Lo que cambia entre el navegador y la app del teléfono: compartir archivos, copiar texto y abrir enlaces.
// En la app, Capacitor inyecta window.Capacitor.Plugins antes de cargar la página: no hace falta empaquetar nada.
const native = () => globalThis.Capacitor?.Plugins ?? {}
export const isNative = globalThis.Capacitor?.isNativePlatform?.() === true

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'text/plain': 'txt', 'application/json': 'json' }
const FOLDER = 'compartir'
const KEEP_MS = 60 * 60_000

// Devuelve 'shared' | 'downloaded' | 'cancelled'. En la app, un fallo real lanza un Error; en la web se descarga.
export async function share ({ title, text, files = [] }) {
  return isNative ? shareNative(title, text, files) : shareWeb(title, text, files)
}

async function shareWeb (title, text, files) {
  const list = files.map(f => new File([f.bytes], f.name, { type: f.type }))
  const data = { ...(title && { title }), ...(text && { text }), ...(list.length && { files: list }) }
  if (navigator.share && (!list.length || navigator.canShare?.(data))) {
    try { await navigator.share(data); return 'shared' } catch (e) { if (e?.name === 'AbortError') return 'cancelled' }
  }
  if (!list.length && text) list.push(new File([text], 'texto.txt', { type: 'text/plain' }))
  if (!list.length) throw new Error('No hay nada que compartir.')
  list.forEach(download)
  return 'downloaded'
}

function download (file) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.hidden = true
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

async function shareNative (title, text, files) {
  const { Filesystem, Share } = native()
  const uris = []
  if (files.length) {
    await cleanOld(Filesystem)
    const folder = `${FOLDER}/${Date.now()}`; const used = new Set()
    for (const f of files) {
      let name = safeName(f)
      if (used.has(name)) name = `${used.size}-${name}`
      used.add(name)
      const { uri } = await Filesystem.writeFile({ path: `${folder}/${name}`, data: base64(f.bytes), directory: 'CACHE', recursive: true })
      uris.push(uri)
    }
  }
  try {
    await Share.share({ ...(title && { title, dialogTitle: title }), ...(text && { text }), ...(uris.length && { files: uris }) })
    return 'shared'
  } catch (e) {
    if (/share cancell?ed/i.test(e?.message ?? '')) return 'cancelled'
    throw e
  }
}

// La app que recibe el archivo puede seguir leyéndolo después de compartir: solo se borra lo de hace más de una hora.
async function cleanOld (fs) {
  try {
    const { files } = await fs.readdir({ path: FOLDER, directory: 'CACHE' })
    for (const { name } of files) {
      if (Date.now() - Number(name) > KEEP_MS) await fs.rmdir({ path: `${FOLDER}/${name}`, directory: 'CACHE', recursive: true })
    }
  } catch { /* la primera vez la carpeta no existe */ }
}

// Android deduce el tipo por la extensión y el iPhone exige una URL válida: nombre sencillo y siempre con extensión.
function safeName ({ name, type }) {
  const s = String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '') || 'archivo'
  return /\.[a-z0-9]{2,5}$/i.test(s) ? s : `${s}.${EXT[type] ?? 'bin'}`
}

function base64 (bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function copyText (text) {
  try {
    if (isNative) await native().Clipboard.write({ string: text })
    else await navigator.clipboard.writeText(text)
    return true
  } catch { return isNative ? false : copyOld(text) }
}

// Sin https (o en navegadores antiguos) no existe navigator.clipboard.
function copyOld (text) {
  const t = document.createElement('textarea')
  t.value = text; t.readOnly = true; t.style.position = 'fixed'; t.style.opacity = '0'
  document.body.append(t); t.select()
  try { return document.execCommand('copy') } catch { return false } finally { t.remove() }
}

// AppLauncher y no Browser: así se abre la app instalada (o el navegador del sistema), con su sesión, y no una pestaña interna.
export function openUrl (url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Enlace no válido.')
  if (isNative) native().AppLauncher.openUrl({ url }).catch(e => console.error(e))
  else window.open(url, '_blank', 'noopener')
}
