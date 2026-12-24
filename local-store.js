// Almacén del motor en el navegador (IndexedDB): se usa en GitHub Pages y dentro de la app del móvil.
const done = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })

export class LocalStore {
  static async open () {
    const r = indexedDB.open('kraken-obras', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('sessions', { keyPath: 'id' }); r.result.createObjectStore('files') }
    const store = new LocalStore()
    store.db = await done(r)
    return store
  }

  // Espera a que la transacción termine: solo entonces está guardado de verdad.
  #write (name, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(name, 'readwrite')
      fn(tx.objectStore(name))
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error?.name === 'QuotaExceededError' ? new Error('No queda espacio en este dispositivo.') : tx.error)
    })
  }

  load () { return done(this.db.transaction('sessions').objectStore('sessions').getAll()) }
  saveSession (s) { return this.#write('sessions', o => o.put(s)) }
  putFile (id, file, bytes) { return this.#write('files', o => o.put(bytes, `${id}/${file}`)) }
  getFile (id, file) { return done(this.db.transaction('files').objectStore('files').get(`${id}/${file}`)) }
  exportFinal () { return { ok: false, error: 'Compártela para guardarla en Drive.' } }
}
