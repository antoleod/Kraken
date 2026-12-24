// Lectura de una sesión: en qué punto está cada IA y qué toca ahora.
import { AGENTS, CRITICS, KINDS, artistOf } from './core/rules.js'
import { and, num, theVersion } from './ui.js'

// Encargos abiertos desde aquí: distinguen lo que haces tú de lo que hace un conector.
const MINE = 'kraken:mano'
export const mine = {
  all () { try { return JSON.parse(localStorage.getItem(MINE)) ?? [] } catch { return [] } },
  has (k) { return this.all().includes(k) },
  add (k) { if (!this.has(k)) localStorage.setItem(MINE, JSON.stringify([...this.all(), k].slice(-200))) },
  del (k) { localStorage.setItem(MINE, JSON.stringify(this.all().filter(x => x !== k))) }
}
export const taskKey = (id, agent, version) => `${id}:${agent}:${version}`
const isAuto = (s, t, mode) => mode === 'server' && t.agent !== 'autor' && s.working.includes(t) && !mine.has(taskKey(s.id, t.agent, t.version))
const label = a => AGENTS[a].label

export const made = (s, agent, n) => `${agent === 'autor' ? 'Corregiste' : s.kind === 'text' ? 'Reescribió' : 'Dibujó'} ${n}`

export function agentState (s, agent, shown, mode) {
  const v = s.versions[shown]; const maker = agent === artistOf(s)
  const task = [...s.working, ...s.waiting].find(t => t.agent === agent && t.version === shown)
  if (v.reviews[agent]) return { state: 'scored', review: v.reviews[agent] }
  if (task && s.status === 'running') return { state: isAuto(s, task, mode) ? 'auto' : 'turn', task }
  if (s.status === 'failed' && shown === s.versions.length - 1 && s.error?.startsWith(label(agent) + ':')) return { state: 'failed', text: 'Se ha parado' }
  if (!maker) return { state: 'idle', text: s.status === 'failed' ? 'En pausa' : 'Sin nota' }
  if (s.versions[shown + 1]) return { state: 'made', made: shown + 1, text: made(s, agent, `la versión ${shown + 1}`) }
  if (s.status === 'failed') return { state: 'idle', text: 'En pausa' }
  if (s.status === 'running' && shown < s.rounds) return { state: 'idle', text: agent === 'autor' ? 'Esperas las notas' : 'Espera las notas' }
  if (shown > 0) return { state: 'made', made: shown, text: made(s, agent, 'esta versión') }
  return { state: 'idle', text: 'No ha hecho falta' }
}

// Qué pasa ahora, en una frase.
export function statusLine (s, mode) {
  if (s.status === 'failed') return `Se ha parado. ${s.error ?? ''}`
  if (s.status === 'done') {
    const v = s.versions[s.best]
    if (s.best > 0) return `Gana ${theVersion(s.best)} con ${num(v.average)} de media.`
    return s.versions.length === 1 ? `Te quedas con la original: ${num(v.average)} de media.` : `La original sigue siendo la mejor: ${num(v.average)} de media.`
  }
  const tasks = [...s.working, ...s.waiting]; const hand = tasks.filter(t => !isAuto(s, t, mode)); const names = list => and(list.map(t => label(t.agent)))
  if (!hand.length) return `${names(tasks)} ${tasks.length > 1 ? 'están' : 'está'} trabajando…`
  const t = hand[0]
  if (t.kind === 'review') return `Te toca: pide a ${names(hand)} su nota para ${theVersion(t.version)}.`
  if (t.agent === 'autor') return `Te toca: corrige ${KINDS[s.kind].one} y sube la versión ${t.version + 1}.`
  return `Te toca: pide a ${label(t.agent)} que ${s.kind === 'text' ? 'reescriba' : 'dibuje'} la versión ${t.version + 1}.`
}
export const critics = and(CRITICS.map(label))
