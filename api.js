// Dos formas de trabajar con la misma interfaz: el servidor de Kraken si responde, o el motor dentro del navegador.
import { Kraken } from './core/engine.js'
import { LocalStore } from './local-store.js'

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', pdf: 'application/pdf', epub: 'application/epub+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
export const mimeOf = file => MIME[file.split('.').pop()]

const base64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

async function call (path, data) {
  let res
  try {
    res = await fetch('./api/' + path, data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : { cache: 'no-store' })
  } catch { throw new Error('No hay conexión con el servidor de Kraken.') }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(out.error ?? 'El servidor de Kraken no responde bien.'), { status: res.status })
  return out
}

const server = {
  mode: 'server',
  list: () => call('sessions'),
  get: id => call(`sessions/${id}`),
  create: async ({ file, ...d }) => call('sessions', { ...d, file: file && await base64(file) }),
  open: async (id, agent) => (await call(`sessions/${id}/open`, { agent })).task,
  complete: async (id, { file, ...d }) => call(`tasks/${id}/complete`, { ...d, file: file && await base64(file) }),
  retry: id => call(`sessions/${id}/retry`, {}),
  finish: id => call(`sessions/${id}/finish`, {}),
  file: async (id, v) => {
    const res = await fetch(`./api/sessions/${id}/file/${v.n}`)
    if (!res.ok) throw new Error('No se pudo cargar esta versión.')
    return res.blob()
  }
}

async function local () {
  const store = await LocalStore.open()
  const kraken = new Kraken({ store, sessions: await store.load() })
  // Dos pestañas abiertas: cuando una guarda, la otra vuelve a leer.
  const channel = new BroadcastChannel('kraken')
  channel.onmessage = async () => { kraken.sessions = new Map((await store.load()).map(s => [s.id, s])) }
  const saved = async p => { const s = await p; channel.postMessage(1); return s }
  const bytes = async blob => blob && new Uint8Array(await blob.arrayBuffer())
  return {
    mode: 'local',
    list: async () => kraken.list().map(s => kraken.view(s)),
    get: async id => kraken.view(kraken.get(id)),
    create: async d => {
      navigator.storage?.persist?.().catch(() => {}) // pide al navegador que no borre las obras por su cuenta
      return kraken.view(await saved(kraken.create({ ...d, file: await bytes(d.file) })))
    },
    open: (id, agent) => saved(kraken.open(id, agent)),
    complete: async (id, d) => kraken.view(await saved(kraken.complete(id, { ...d, file: await bytes(d.file) }))),
    retry: async id => kraken.view(await saved(kraken.retry(id))),
    finish: async id => kraken.view(await saved(kraken.finish(id))),
    file: async (id, v) => {
      const b = await store.getFile(id, v.file)
      if (!b) throw new Error('Falta esta versión en este dispositivo.')
      return new Blob([b], { type: mimeOf(v.file) })
    },
    markSaved: async id => { const s = kraken.get(id); s.drive = { ok: true }; await saved(store.saveSession(s)); return kraken.view(s) }
  }
}

export async function connect () {
  if (globalThis.Capacitor?.isNativePlatform?.()) return local()
  // Se recuerda por carpeta: si aquí hubo un servidor y ahora no contesta, se avisa en vez de enseñar una lista vacía.
  const key = 'kraken:servidor:' + new URL('./', location.href).pathname
  try {
    const res = await fetch('./api/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if ((await res.json()).service === 'kraken') { localStorage.setItem(key, '1'); return server }
  } catch {}
  if (localStorage.getItem(key)) throw new Error('El servidor de Kraken no contesta. Comprueba que está encendido en tu ordenador.')
  return local()
}
