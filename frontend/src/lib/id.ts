// UUID v4 nuevo. `crypto.randomUUID` solo existe en contextos seguros (HTTPS o
// localhost): en la red del colegio la app se abre como http://192.168.x.x y
// ahí no está. `crypto.getRandomValues` sí está en todos los contextos.
export function nuevoId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
