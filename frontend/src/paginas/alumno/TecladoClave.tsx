import { useEffect, useRef, useState } from 'react'
import { EMOJIS_CLAVE, LARGO_CLAVE, emojiClave } from '../../contenido/claves.ts'
import { AVISOS_ENTRADA, NO_SE_PUDO_ENTRAR, PREGUNTA_CLAVE } from '../../contenido/frases.ts'
import { repo } from '../../datos/index.ts'
import type { PerfilAlumno } from '../../dominio/tipos.ts'
import { hablar } from '../../lib/audio.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { BotonNino } from '../../ui/nino.tsx'

// Después de tocar su foto, el niño toca sus 3 emojis en orden (los de su
// tarjeta). Sin escribir. La grilla no cambia de lugar: la recuerda por posición.
// Clave incorrecta: se sacude y vuelve a empezar. Perfil bloqueado u ocupado:
// vuelve a la lista de perfiles.

export function TecladoClave({
  perfil,
  alEntrar,
  alVolver,
}: {
  perfil: PerfilAlumno
  // Recibe dónde está su avatar, para que el saludo parta desde ahí.
  alEntrar: (avatar: DOMRect) => void
  // Con el motivo si no pudo entrar (para sacudir su perfil en la lista).
  alVolver: (motivo?: string) => void
}) {
  const [tocados, setTocados] = useState<string[]>([])
  const [enviando, setEnviando] = useState(false)
  const [sacudir, setSacudir] = useState(0)
  const avatar = useRef<HTMLSpanElement>(null)

  useEffect(() => hablar(PREGUNTA_CLAVE), [])

  const tocar = async (id: string) => {
    if (enviando || tocados.length >= LARGO_CLAVE || tocados.includes(id)) return
    const nuevos = [...tocados, id]
    setTocados(nuevos)
    if (nuevos.length < LARGO_CLAVE) return

    setEnviando(true)
    try {
      await repo.entrarComoAlumno(perfil.id, nuevos)
    } catch (e) {
      const motivo = (e as Error).message
      hablar(AVISOS_ENTRADA[motivo] ?? NO_SE_PUDO_ENTRAR)
      setEnviando(false)
      if (motivo === 'clave_incorrecta') {
        setSacudir((n) => n + 1)
        setTocados([])
      } else {
        alVolver(motivo)
      }
      return
    }
    alEntrar((avatar.current ?? document.body).getBoundingClientRect())
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={PREGUNTA_CLAVE} className="saludo-velo fixed inset-0 z-50 grid place-items-center overflow-y-auto px-4 py-6">
      <div className="grid w-full max-w-md justify-items-center gap-5 rounded-[2rem] bg-white p-6 shadow-[0_0_0_4px_var(--color-contorno)]">
        <div className="flex items-center gap-4">
          <span ref={avatar}>
            <Avatar estudiante={perfil} className="size-20 text-5xl" />
          </span>
          <span className="text-[1.1em] font-bold">{perfil.nombre.toUpperCase()}</span>
        </div>

        {/* Lo que lleva tocado: 3 casillas. */}
        <div key={sacudir} className={`flex gap-3 ${sacudir ? 'animate-sacudir' : ''}`} aria-live="polite">
          {Array.from({ length: LARGO_CLAVE }, (_, i) => {
            const e = tocados[i] ? emojiClave(tocados[i]) : undefined
            return (
              <span
                key={i}
                aria-label={e?.nombre ?? 'Vacío'}
                className={`grid size-16 place-items-center rounded-2xl border-3 text-4xl ${e ? 'border-nino-azul bg-celeste-fondo' : 'border-dashed border-borde'}`}
              >
                {e?.emoji}
              </span>
            )
          })}
        </div>

        <ul className="grid grid-cols-3 gap-3">
          {EMOJIS_CLAVE.map((e) => (
            <li key={e.id}>
              <BotonNino
                voz={e.nombre}
                disabled={enviando || tocados.includes(e.id)}
                onClick={() => void tocar(e.id)}
                className="grid size-20 place-items-center text-5xl disabled:opacity-40 sm:size-24"
              >
                <span aria-hidden="true">{e.emoji}</span>
              </BotonNino>
            </li>
          ))}
        </ul>

        <div className="flex w-full justify-between gap-3">
          <BotonNino voz="Volver" disabled={enviando} onClick={() => alVolver()} className="px-5 py-2.5 text-[0.8em] font-bold">
            ← VOLVER
          </BotonNino>
          <BotonNino
            voz="Borrar"
            disabled={enviando || tocados.length === 0}
            onClick={() => setTocados((t) => t.slice(0, -1))}
            className="px-5 py-2.5 text-[0.8em] font-bold disabled:opacity-40"
          >
            BORRAR ⌫
          </BotonNino>
        </div>
      </div>
    </div>
  )
}
