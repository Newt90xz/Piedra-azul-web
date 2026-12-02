import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSesion } from '../../app/Sesion.tsx'
import { emojiClave } from '../../contenido/claves.ts'
import { repo } from '../../datos/index.ts'
import type { ClaveAlumno } from '../../dominio/tipos.ts'
import { useConsulta } from '../../lib/useConsulta.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { AvisoError, Boton, BotonEnlace, Encabezado, Tarjeta } from '../../ui/aula.tsx'

// Claves de emojis de los niños: la docente las ve, las regenera y las imprime
// en tarjetas. El niño toca su foto y luego sus 3 emojis en orden. Cada curso
// decide si las pide (apagado por defecto: los niños entran solo con su foto).

const SIN_MIGRACION = 'Las claves aún no están disponibles: falta aplicar en Supabase la migración 20261130120000_claves_emoji.'

const bloqueada = (c: ClaveAlumno | undefined) => !!c?.bloqueadaHasta && new Date(c.bloqueadaHasta) > new Date()

// Los 3 emojis en orden, con su nombre debajo si hay espacio.
export function EmojisClave({ clave, conNombres = false, className = '' }: { clave: string[]; conNombres?: boolean; className?: string }) {
  const nombres = clave.map((id) => emojiClave(id)?.nombre ?? id).join(', ')
  return (
    <span className={`inline-flex gap-3 ${className}`} role="img" aria-label={`Clave: ${nombres}`}>
      {clave.map((id, i) => {
        const e = emojiClave(id)
        return (
          <span key={i} aria-hidden="true" className="grid justify-items-center">
            <span className="grid size-[1.5em] place-items-center rounded-xl bg-celeste-fondo">{e?.emoji ?? '?'}</span>
            {conNombres && <span className="mt-1 text-[0.3em] font-semibold whitespace-nowrap text-tinta-suave">{i + 1}. {e?.nombre}</span>}
          </span>
        )
      })}
    </span>
  )
}

// Ficha del estudiante: su clave, con regenerar y desbloquear.
export function SeccionClave({ estudianteId, nombre }: { estudianteId: string; nombre: string }) {
  const { cursoId } = useSesion()
  const [confirmar, setConfirmar] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const { datos: consulta, error, recargar } = useConsulta(async () => {
    const pide = await repo.pideClaveCurso(cursoId)
    if (pide === null) return { pide, clave: null }
    return { pide, clave: (await repo.clavesCurso(cursoId)).find((c) => c.estudianteId === estudianteId) ?? null }
  }, [cursoId, estudianteId])
  const datos = consulta?.clave

  const ejecutar = async (accion: () => Promise<unknown>) => {
    setFallo(false)
    setOcupado(true)
    try {
      await accion()
      setConfirmar(false)
      recargar()
    } catch {
      setFallo(true)
    } finally {
      setOcupado(false)
    }
  }

  if (error && consulta === undefined) return <AvisoError alReintentar={recargar} />
  if (consulta === undefined) return null
  if (consulta.pide === null)
    return (
      <Tarjeta className="mb-6">
        <h2 className="text-lg font-bold">Clave para entrar</h2>
        <p className="mt-1 text-sm text-tinta-suave">{SIN_MIGRACION}</p>
      </Tarjeta>
    )

  return (
    <Tarjeta className="mb-6">
      <div className="flex flex-wrap items-center gap-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">Clave para entrar</h2>
          <p className="mt-1 text-sm text-tinta-suave">
            {nombre} toca su foto y luego estos emojis, en este orden. No la compartas con otros niños.
          </p>
        </div>
        {datos ? <EmojisClave clave={datos.clave} conNombres className="text-4xl" /> : <span className="text-tinta-suave">Sin clave</span>}
      </div>

      {!consulta.pide && (
        <p className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-celeste-fondo px-4 py-3 text-sm text-marino">
          Este curso aún no pide la clave: los niños entran solo tocando su foto.
          <BotonEnlace to="/docente/claves" variante="suave" className="px-2 py-1">Activarla en Claves de entrada</BotonEnlace>
        </p>
      )}

      {bloqueada(datos ?? undefined) && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-semibold text-[#b42318]">
          🔒 Bloqueado por 3 claves incorrectas seguidas (se desbloquea solo en unos minutos). Si no fue {nombre}, alguien intentó entrar a su perfil.
          <Boton variante="suave" disabled={ocupado} onClick={() => void ejecutar(() => repo.desbloquearClave(estudianteId))}>
            Desbloquear ahora
          </Boton>
        </p>
      )}

      {fallo && <p role="alert" className="mt-3 text-sm font-semibold text-[#b42318]">No se pudo guardar. Intenta otra vez.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {confirmar ? (
          <>
            <span className="font-semibold">La clave actual dejará de servir. ¿Generar una nueva?</span>
            <Boton variante="secundario" disabled={ocupado} onClick={() => void ejecutar(() => repo.regenerarClave(estudianteId))}>
              Sí, generar nueva
            </Boton>
            <Boton variante="suave" onClick={() => setConfirmar(false)}>Cancelar</Boton>
          </>
        ) : (
          <>
            <Boton variante="suave" onClick={() => setConfirmar(true)}>{datos ? 'Generar clave nueva' : 'Generar clave'}</Boton>
            <BotonEnlace to={`/docente/claves?estudiante=${estudianteId}`} variante="suave">Imprimir tarjeta</BotonEnlace>
          </>
        )}
      </div>
    </Tarjeta>
  )
}

// Interruptor del curso: si los niños deben tocar su clave para entrar.
function PedirClave({ pide, alCambiar }: { pide: boolean; alCambiar: () => void }) {
  const { cursoId } = useSesion()
  const [confirmar, setConfirmar] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const cambiar = async (pedir: boolean) => {
    setFallo(false)
    setOcupado(true)
    try {
      await repo.configurarPideClave(cursoId, pedir)
      setConfirmar(false)
      alCambiar()
    } catch {
      setFallo(true)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Tarjeta className="mb-6 print:hidden">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{pide ? '🔒 Este curso pide la clave al entrar' : 'Este curso no pide clave'}</h2>
          <p className="mt-1 text-sm text-tinta-suave">
            {pide
              ? 'Cada niño toca su foto y luego sus 3 emojis. Así nadie puede entrar al perfil de un compañero y cambiar su avance.'
              : 'Los niños entran solo tocando su foto. Al activar la clave, cada uno deberá tocar además sus 3 emojis.'}
          </p>
        </div>
        {!confirmar && (
          <Boton variante={pide ? 'suave' : 'primario'} disabled={ocupado} onClick={() => (pide ? void cambiar(false) : setConfirmar(true))}>
            {pide ? 'Dejar de pedir clave' : 'Pedir clave'}
          </Boton>
        )}
      </div>
      {confirmar && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-semibold">Entrega antes las tarjetas: sin su clave, los niños no podrán entrar. ¿Activarla?</span>
          <Boton disabled={ocupado} onClick={() => void cambiar(true)}>
            Sí, pedir clave
          </Boton>
          <Boton variante="suave" onClick={() => setConfirmar(false)}>Cancelar</Boton>
        </div>
      )}
      {fallo && <p role="alert" className="mt-3 text-sm font-semibold text-[#b42318]">No se pudo guardar. Intenta otra vez.</p>}
    </Tarjeta>
  )
}

// Tarjetas para imprimir y recortar: una por niño (o solo la de uno con ?estudiante=).
export default function TarjetasClaves() {
  const { cursoId } = useSesion()
  const [params] = useSearchParams()
  const solo = params.get('estudiante')
  const { datos: consulta, error, recargar } = useConsulta(
    async () => {
      const pide = await repo.pideClaveCurso(cursoId)
      if (pide === null) return { pide, tarjetas: [] }
      const [estudiantes, claves] = await Promise.all([repo.listarEstudiantes(cursoId), repo.clavesCurso(cursoId)])
      const tarjetas = estudiantes
        .filter((e) => e.activo && (!solo || e.id === solo))
        .map((e) => ({ estudiante: e, clave: claves.find((c) => c.estudianteId === e.id) }))
      return { pide, tarjetas }
    },
    [cursoId, solo],
  )

  if (error && !consulta) return <AvisoError alReintentar={recargar} />
  if (!consulta) return null
  const datos = consulta.tarjetas

  return (
    <>
      <div className="print:hidden">
        <BotonEnlace to="/docente/estudiantes" variante="suave" className="mb-5">← Volver a estudiantes</BotonEnlace>
        <Encabezado
          antetitulo="Estudiantes"
          titulo="Claves de entrada"
          descripcion="Imprime las tarjetas, recórtalas y entrega a cada niño la suya. Si alguien conoce la clave de otro, genérale una nueva desde su ficha."
          accion={consulta.pide !== null && <Boton onClick={() => window.print()}>Imprimir</Boton>}
        />
        {consulta.pide === null ? (
          <Tarjeta className="mb-6">
            <p className="text-tinta-suave">{SIN_MIGRACION}</p>
          </Tarjeta>
        ) : (
          <PedirClave pide={consulta.pide} alCambiar={recargar} />
        )}
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3 print:gap-3">
        {datos.map(({ estudiante, clave }) => (
          <li key={estudiante.id} className="flex break-inside-avoid flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-borde bg-white p-5 text-center">
            <Avatar estudiante={estudiante} className="size-16 text-4xl" />
            <span className="text-xl font-bold">{estudiante.nombre.toUpperCase()}</span>
            {clave ? <EmojisClave clave={clave.clave} conNombres className="text-4xl" /> : <span className="text-tinta-suave">Sin clave</span>}
          </li>
        ))}
      </ul>
      {consulta.pide !== null && datos.length === 0 && <p className="text-tinta-suave">No hay estudiantes activos en este curso.</p>}
    </>
  )
}
