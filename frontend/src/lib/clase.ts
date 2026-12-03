import { etiquetaPaso, planDeSala } from '../contenido/contenidos.ts'
import { nivelDe } from '../contenido/exigencia.ts'
import type { Conectado, Estudiante, ProgresoSala, Sala } from '../dominio/tipos.ts'

// Lo que pasa en la clase ahora, para el panel docente (Inicio y Salas).

// Igual que la base: un dispositivo sin señales por 10 minutos se da por apagado.
export const VIGENTE_MS = 10 * 60_000
export const enLinea = (c: Conectado | undefined) => !!c && Date.now() - new Date(c.vistoEn).getTime() < VIGENTE_MS

// Avance que vale para la sala y el plan actuales; otro plan o sala parte en cero.
export function avanceEn(sala: Pick<Sala, 'id' | 'asignacion'>, p: ProgresoSala | undefined) {
  return p && p.salaId === sala.id && p.asignacion === sala.asignacion ? p : undefined
}

// En qué va un niño dentro de su sala, para mostrarlo en su ficha (lo mismo que
// se ve en Salas). Solo lee: no cambia la sala ni su avance.
export type EnQueVa =
  | { tipo: 'recreo' }
  | { tipo: 'sin-plan' }
  | { tipo: 'termino'; pasa: boolean }
  | {
      tipo: 'actividad'
      contenido: string
      actividad: string
      numero: number
      total: number
      intento: number
      necesitaAyuda: boolean
      dificultad: string
      // La dificultad la fijó la docente para este niño (si no, es la de la sala).
      dificultadPropia: boolean
    }

export function enQueVa(sala: Sala, progreso: ProgresoSala | undefined, estudiante: Estudiante): EnQueVa {
  if (sala.tipo === 'recreo') return { tipo: 'recreo' }
  const plan = planDeSala(sala.plan)
  if (plan.length === 0) return { tipo: 'sin-plan' }
  const p = avanceEn(sala, progreso)
  const paso = p?.paso ?? 0
  if (paso >= plan.length) return { tipo: 'termino', pasa: Boolean(sala.siguienteSala) }
  const actual = plan[paso]
  return {
    tipo: 'actividad',
    contenido: actual.contenido.titulo,
    actividad: etiquetaPaso(actual.contenido, actual.numero),
    numero: paso + 1,
    total: plan.length,
    intento: (p?.repeticiones ?? 0) + 1,
    necesitaAyuda: Boolean(p?.necesitaAyuda),
    dificultad: nivelDe(estudiante.ajustes.dificultad ?? actual.exigencia).nombre,
    dificultadPropia: Boolean(estudiante.ajustes.dificultad),
  }
}
