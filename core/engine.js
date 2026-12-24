// Motor de Kraken, sin dependencias de Node ni del navegador. El almacén (store) decide dónde se guarda:
//   saveSession(s), putFile(sessionId, file, bytes), getFile(sessionId, file) -> bytes
//   exportFinal(session, report) -> { ok, error? }   (carpeta de Drive en el servidor; compartir a mano en el móvil)
import { KINDS, TARGETS, AUDIENCES, AGENTS, CRITICS, GOOD_ENOUGH, artistOf, reviewPrompt, improvePrompt, parseReview, average, fileType, kindOf } from './rules.js'

export class KrakenError extends Error {
  constructor (status, message) { super(message); this.status = status }
}
const LEASE_MS = 12 * 60_000
const MAX_ATTEMPTS = 3
const uuid = () => globalThis.crypto.randomUUID()

export class Kraken {
  constructor ({ store, sessions = [], now = Date.now }) {
    this.store = store; this.now = now
    this.sessions = new Map(sessions.map(s => [s.id, s]))
  }

  async #save (s) { s.updatedAt = new Date(this.now()).toISOString(); await this.store.saveSession(s) }

  get (id) {
    const s = this.sessions.get(id)
    if (!s) throw new KrakenError(404, 'Esa obra no existe.')
    return s
  }

  list () { return [...this.sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }

  // file: Uint8Array, o text: el contenido escrito. El tipo (imagen, texto o libro) sale del propio archivo.
  async create ({ name, target, audience = 'todos', rounds = 1, notes = '', file, text }) {
    name = String(name ?? '').trim().slice(0, 80)
    if (!name) throw new KrakenError(400, 'Falta el nombre.')
    if (typeof text === 'string') file = new TextEncoder().encode(text)
    const kind = file?.length ? kindOf(file) : null
    if (!kind) throw new KrakenError(400, 'Trae una imagen (PNG, JPG, WebP), un texto o un libro (PDF, EPUB, Word).')
    target ??= Object.keys(TARGETS).find(t => TARGETS[t].kind === kind)
    if (!Object.hasOwn(TARGETS, target) || TARGETS[target].kind !== kind) throw new KrakenError(400, `Ese destino no sirve para ${KINDS[kind].one}.`)
    if (!Object.hasOwn(AUDIENCES, audience)) throw new KrakenError(400, 'Ese público no existe.')
    if (![1, 2].includes(rounds)) throw new KrakenError(400, 'Las rondas pueden ser 1 o 2.')
    const s = { id: uuid(), name, kind, target, audience, rounds, notes: String(notes ?? '').slice(0, 1000), status: 'running', versions: [], tasks: [], best: null, drive: null, error: null, createdAt: new Date(this.now()).toISOString() }
    await this.#addVersion(s, file, 'original')
    this.sessions.set(s.id, s); await this.#save(s)
    return s
  }

  // Comprueba lo que devuelve quien mejora la obra y lo deja en bytes.
  async #improved (s, t, file, text) {
    if (s.kind === 'text' && typeof text === 'string') {
      text = text.trim().replace(/^```\w*\n([\s\S]*)\n```$/, '$1').trim()
      const before = new TextDecoder().decode(await this.store.getFile(s.id, s.versions[t.version].file))
      if (text.length < before.length * 0.4) throw new KrakenError(422, 'El texto parece incompleto: es mucho más corto que el anterior.')
      return new TextEncoder().encode(text)
    }
    if (!file?.length || !KINDS[s.kind].types.includes(fileType(file))) throw new KrakenError(422, `Eso no sirve como ${KINDS[s.kind].label.toLowerCase()}. Formatos: ${KINDS[s.kind].types.join(', ')}.`)
    return file
  }

  async #addVersion (s, bytes, by) {
    const n = s.versions.length
    const file = `v${n}.${fileType(bytes)}`
    await this.store.putFile(s.id, file, bytes)
    s.versions.push({ n, file, by, reviews: {} })
    for (const agent of CRITICS) this.#task(s, 'review', agent, n)
  }

  #task (s, kind, agent, version) {
    s.tasks.push({ id: uuid(), kind, agent, version, state: 'pending', attempts: 0, leaseUntil: 0, error: null })
  }

  // Entrega el siguiente encargo. Si nadie contesta a tiempo, se vuelve a ofrecer. sessionId limita a una imagen.
  async next ({ agents = Object.keys(AGENTS).filter(a => AGENTS[a].role !== 'author'), sessionId } = {}) {
    const t0 = this.now()
    for (const s of this.list().reverse()) {
      if (s.status !== 'running' || (sessionId && s.id !== sessionId)) continue
      for (const t of s.tasks) {
        if (!agents.includes(t.agent)) continue
        if (t.state === 'working' && t.leaseUntil < t0 && t.manual) { t.state = 'pending'; t.attempts--; t.manual = false } // a mano se tarda: no cuenta como fallo
        if (t.state === 'working' && t.leaseUntil < t0) this.#fail(s, t, 'No hubo respuesta a tiempo.')
        if (s.status !== 'running') { await this.#save(s); break }
        if (t.state !== 'pending') continue
        t.state = 'working'; t.attempts++; t.leaseUntil = t0 + LEASE_MS; t.lease = uuid()
        await this.#save(s)
        return this.#order(s, t)
      }
    }
    return null
  }

  async #order (s, t) {
    const v = s.versions[t.version]
    const text = s.kind === 'text' ? new TextDecoder().decode(await this.store.getFile(s.id, v.file)) : undefined
    return { id: t.id, lease: t.lease, sessionId: s.id, name: s.name, content: s.kind, kind: t.kind, agent: t.agent, version: t.version, file: v.file, prompt: t.kind === 'review' ? reviewPrompt(s, text) : improvePrompt(s, v, text) }
  }

  // Modo a mano: abre (o retoma) el encargo de una IA concreta en una imagen, sin gastar intentos al reabrirlo.
  async open (sessionId, agent) {
    const s = this.get(sessionId)
    const t = s.tasks.find(x => x.agent === agent && x.state === 'working')
    if (t) { t.manual = true; t.leaseUntil = this.now() + LEASE_MS; await this.#save(s); return this.#order(s, t) }
    const order = await this.next({ agents: [agent], sessionId })
    if (!order) throw new KrakenError(409, 'Esa IA no tiene nada pendiente aquí.')
    s.tasks.find(x => x.id === order.id).manual = true; await this.#save(s)
    return order
  }

  #find (id, lease) {
    for (const s of this.sessions.values()) {
      const t = s.tasks.find(x => x.id === id)
      if (!t) continue
      if (t.state !== 'working' || t.lease !== lease) throw new KrakenError(409, 'Ese encargo ya no está en curso.')
      return [s, t]
    }
    throw new KrakenError(404, 'Ese encargo no existe.')
  }

  #fail (s, t, error) {
    t.error = String(error).slice(0, 500)
    t.state = t.attempts >= MAX_ATTEMPTS ? 'failed' : 'pending'
    if (t.state === 'failed') { s.status = 'failed'; s.error = `${AGENTS[t.agent].label}: ${t.error}` }
  }

  // release: no llegó a pedirse (sesión cerrada, límite de uso), así que no gasta intento.
  async fail (id, { lease, error, release = false }) {
    const [s, t] = this.#find(id, lease)
    if (release) t.attempts--
    this.#fail(s, t, error || 'Error sin detalle.'); await this.#save(s)
    return s
  }

  // manual: una respuesta mal pegada se avisa, pero no gasta intentos.
  async complete (id, { lease, text, file, manual = false }) {
    const [s, t] = this.#find(id, lease)
    let review, bytes
    try { if (t.kind === 'review') review = parseReview(text); else bytes = await this.#improved(s, t, file, text) } catch (e) {
      if (!manual) { this.#fail(s, t, e.message); await this.#save(s) }
      throw new KrakenError(422, e.message)
    }
    this.#find(id, lease) // pudo cerrarse mientras se leía el archivo
    t.state = 'done'; t.error = null
    if (review) {
      s.versions[t.version].reviews[t.agent] = review
      await this.#advance(s)
    } else {
      try { await this.#addVersion(s, bytes, t.agent) } catch (e) { this.#fail(s, t, e.message); await this.#save(s); throw e }
    }
    await this.#save(s)
    return s
  }

  async #advance (s) {
    const v = s.versions.at(-1)
    if (Object.keys(v.reviews).length < CRITICS.length) return
    if (v.n < s.rounds && average(v) < GOOD_ENOUGH) return this.#task(s, 'improve', artistOf(s), v.n)
    await this.#close(s)
  }

  // Gana la mejor nota, no la última: una ronda puede empeorar la obra. Con empate, la más reciente.
  async #close (s) {
    s.best = s.versions.filter(v => average(v) !== null).reduce((a, x) => average(x) >= average(a) ? x : a).n
    s.status = 'done'
    await this.#export(s)
  }

  // Terminar ya, sin hacer la versión que falta. Solo cuando la última versión tiene todas sus notas.
  async finish (id) {
    const s = this.get(id)
    const t = s.tasks.find(x => x.kind === 'improve' && x.state !== 'done')
    if (!t) throw new KrakenError(409, 'Todavía faltan notas.')
    s.tasks = s.tasks.filter(x => x !== t); s.error = null
    await this.#close(s); await this.#save(s)
    return s
  }

  async #export (s) {
    try { s.drive = await this.store.exportFinal(s, report(s)) } catch (e) { console.error(e); s.drive = { ok: false, error: 'No se pudo escribir en la carpeta de Drive. Comprueba que Drive está abierto y tiene espacio.' } }
  }

  async retry (id) {
    const s = this.get(id)
    if (s.status === 'done' && !s.drive?.ok) await this.#export(s)
    else if (s.status === 'failed') {
      for (const t of s.tasks) if (t.state === 'failed') { t.state = 'pending'; t.attempts = 0; t.error = null }
      s.status = 'running'; s.error = null
    } else throw new KrakenError(409, 'No hay nada que reintentar.')
    await this.#save(s)
    return s
  }

  versionFile (id, n) {
    const v = /^\d+$/.test(n) ? this.get(id).versions[n] : (this.get(id), null)
    if (!v) throw new KrakenError(404, 'Esa versión no existe.')
    return v.file
  }

  view (s) {
    const list = state => s.tasks.filter(t => t.state === state).map(t => ({ agent: t.agent, kind: t.kind, version: t.version, error: t.error }))
    return {
      id: s.id, name: s.name, kind: s.kind, target: s.target, audience: s.audience, rounds: s.rounds, notes: s.notes, status: s.status, error: s.error, best: s.best,
      saved: s.drive?.ok ?? null, saveError: s.drive?.error ?? null, createdAt: s.createdAt,
      canFinish: s.tasks.some(t => t.kind === 'improve' && t.state !== 'done'),
      versions: s.versions.map(v => ({ n: v.n, by: v.by, file: v.file, reviews: v.reviews, average: average(v) })),
      working: list('working'), waiting: list('pending')
    }
  }
}

export const folderName = s => `${s.name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/[. ]+$/, '') || 'obra'} ${s.id.slice(0, 8)}`

export function report (s) {
  return s.versions.map(v => [
    `VERSIÓN ${v.n}${v.n === s.best ? ' (FINAL)' : ''} - media ${average(v)}/10`,
    ...Object.entries(v.reviews).map(([a, r]) => [`${AGENTS[a].label}: ${r.score}/10. ${r.phrase}`, ...r.changes.map(c => '  - ' + c)].join('\n'))
  ].join('\n')).join('\n\n') + '\n'
}
