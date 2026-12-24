// PDF con pdf.js, copiado en vendor/pdfjs y cargado solo cuando hay un PDF delante.
let lib
async function load () {
  lib ??= import('./vendor/pdfjs/pdf.min.js').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', import.meta.url).href; return m })
  return lib.catch(e => { lib = null; throw e })
}

export async function openPdf (blob) {
  const m = await load()
  const data = new Uint8Array(await blob.arrayBuffer())
  const task = m.getDocument({ data, isEvalSupported: false, useWasm: false, wasmUrl: new URL('./vendor/pdfjs/', import.meta.url).href, enableXfa: false })
  const doc = await task.promise
  return {
    pages: doc.numPages,
    // width: ancho en píxeles reales del dibujo
    async page (n, width) {
      const page = await doc.getPage(n); const base = page.getViewport({ scale: 1 })
      const scale = Math.min(width / base.width, 3000 / base.height)
      const viewport = page.getViewport({ scale }); const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width)); canvas.height = Math.max(1, Math.round(viewport.height))
      await page.render({ canvas, viewport }).promise; page.cleanup()
      const png = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Sin memoria para dibujar la página.'))))
      canvas.width = canvas.height = 0
      return png
    },
    close: () => task.destroy()
  }
}
