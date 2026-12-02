import { describe, expect, it } from 'vitest'
import { EMOJIS_CLAVE, LARGO_CLAVE, claveAlAzar } from './claves.ts'

const migraciones = Object.values(import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true })).join('\n')

describe('claves de emojis', () => {
  it('usa los mismos emojis, en el mismo orden, que la base', () => {
    const definicion = /function privado\.emojis_clave\(\)[\s\S]*?array\[([^\]]+)\]/.exec(migraciones)
    expect(definicion, 'privado.emojis_clave en supabase/migrations').not.toBeNull()
    const enBase = definicion![1].split(',').map((x) => x.trim().replace(/'/g, ''))
    expect(enBase).toEqual(EMOJIS_CLAVE.map((e) => e.id))
  })

  it('no repite ids ni emojis', () => {
    expect(new Set(EMOJIS_CLAVE.map((e) => e.id)).size).toBe(EMOJIS_CLAVE.length)
    expect(new Set(EMOJIS_CLAVE.map((e) => e.emoji)).size).toBe(EMOJIS_CLAVE.length)
  })

  it('genera 3 emojis distintos del catálogo', () => {
    const ids = new Set(EMOJIS_CLAVE.map((e) => e.id))
    for (let i = 0; i < 200; i++) {
      const clave = claveAlAzar()
      expect(clave).toHaveLength(LARGO_CLAVE)
      expect(new Set(clave).size).toBe(LARGO_CLAVE)
      for (const id of clave) expect(ids.has(id)).toBe(true)
    }
  })
})
