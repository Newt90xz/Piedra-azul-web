import { useEffect, useState } from 'react'
import { detenerMusica, iniciarMusica } from '../../lib/musica.ts'
import { BotonNino, useNino } from '../../ui/nino.tsx'
import { MiniJuego } from '../alumno/MiniJuego.tsx'
import { Tienda } from './Tienda.tsx'

// Sala de espera: el niño todavía no tiene sala. Juega con los globos o gasta sus
// monedas en la tienda mientras suena una música suave; la sala reemplaza esta
// vista sola en cuanto la docente lo asigna (y la música se apaga). No es el
// recreo: el recreo es lo que viene después de las actividades. Un recreo con
// globos reutiliza esta vista con `recreo`, y solo entonces se titula «RECREO».
export default function Espera({ voz, recreo = false }: { voz?: string; recreo?: boolean }) {
  const [vista, setVista] = useState<'globos' | 'tienda'>('globos')
  const { silenciado } = useNino()
  const [musica, setMusica] = useState(musicaGuardada)

  // Si la docente silenció los efectos del niño, tampoco hay música.
  const suena = musica && !silenciado
  useEffect(() => {
    if (!suena) return
    iniciarMusica()
    return detenerMusica
  }, [suena])

  const alternarMusica = () => {
    setMusica(!musica)
    try {
      sessionStorage.setItem(CLAVE_MUSICA, musica ? 'no' : 'si')
    } catch {
      // Sin almacenamiento, al volver a la espera la música parte encendida.
    }
  }

  return (
    <div className="flex h-full flex-col">
      <nav aria-label={recreo ? 'Recreo' : 'Sala de espera'} className="mx-auto flex max-w-5xl shrink-0 flex-wrap items-center justify-center gap-6 px-6 pt-4">
        {recreo && (
          <h1 className="flex items-center gap-2 rounded-full border-3 border-nino-borde bg-white/85 px-5 py-2 text-[1.2em] leading-none font-bold">
            <span aria-hidden="true">🎠</span> RECREO
          </h1>
        )}
        <Pestana activa={vista === 'globos'} voz="Globos" icono="🎈" alTocar={() => setVista('globos')} />
        <Pestana activa={vista === 'tienda'} voz="Tienda" icono="🛍️" alTocar={() => setVista('tienda')} />
        {!silenciado && (
          <BotonNino
            voz={musica ? 'Apagar la música' : 'Poner música'}
            aria-pressed={musica}
            onClick={alternarMusica}
            className={`centro-emoji relative size-16 text-[1.4em] ${musica ? 'bg-nino-lila' : 'opacity-70'}`}
          >
            <span aria-hidden="true">🎵</span>
            {!musica && (
              <span aria-hidden="true" className="absolute inset-x-2 top-1/2 h-1 -rotate-45 rounded-full bg-nino-tinta/70" />
            )}
          </BotonNino>
        )}
      </nav>
      <div key={vista} className="animate-pantalla min-h-0 flex-1">
        {vista === 'globos' ? <MiniJuego saludo={voz ?? 'Mientras esperas a tu profe, ¡revienta los globos!'} /> : <Tienda />}
      </div>
    </div>
  )
}

const CLAVE_MUSICA = 'leer-para-todos/musica-espera'

function musicaGuardada() {
  try {
    return sessionStorage.getItem(CLAVE_MUSICA) !== 'no'
  } catch {
    return true
  }
}

function Pestana({ activa, voz, icono, alTocar }: { activa: boolean; voz: string; icono: string; alTocar: () => void }) {
  return (
    <BotonNino
      voz={voz}
      aria-pressed={activa}
      onClick={alTocar}
      className={`centro-emoji h-16 w-28 text-[1.6em] ${activa ? 'bg-nino-amarillo' : 'opacity-70'}`}
    >
      <span aria-hidden="true">{icono}</span>
    </BotonNino>
  )
}
