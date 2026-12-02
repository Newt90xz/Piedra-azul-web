// Clave de entrada del niño: 3 emojis distintos, en orden, de esta grilla fija
// (siempre en el mismo lugar, para que la recuerde por posición). La genera la
// base (privado.emojis_clave, mismos ids y mismo orden) y la docente la imprime.

export interface EmojiClave {
  id: string
  emoji: string
  // Lo que dice la voz al apuntarlo y lo que se imprime en la tarjeta.
  nombre: string
}

export const EMOJIS_CLAVE: EmojiClave[] = [
  { id: 'perro', emoji: '🐶', nombre: 'Perro' },
  { id: 'gato', emoji: '🐱', nombre: 'Gato' },
  { id: 'pez', emoji: '🐟', nombre: 'Pez' },
  { id: 'manzana', emoji: '🍎', nombre: 'Manzana' },
  { id: 'flor', emoji: '🌸', nombre: 'Flor' },
  { id: 'estrella', emoji: '⭐', nombre: 'Estrella' },
  { id: 'sol', emoji: '☀️', nombre: 'Sol' },
  { id: 'auto', emoji: '🚗', nombre: 'Auto' },
  { id: 'pelota', emoji: '⚽', nombre: 'Pelota' },
]

export const LARGO_CLAVE = 3

export function emojiClave(id: string) {
  return EMOJIS_CLAVE.find((e) => e.id === id)
}

// Misma regla que la base (privado.nueva_clave): 3 distintos al azar.
export function claveAlAzar(): string[] {
  const restantes = [...EMOJIS_CLAVE]
  const clave: string[] = []
  while (clave.length < LARGO_CLAVE) {
    const [e] = restantes.splice(crypto.getRandomValues(new Uint32Array(1))[0] % restantes.length, 1)
    clave.push(e.id)
  }
  return clave
}
