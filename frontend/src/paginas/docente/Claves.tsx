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
// en tarjetas. El niño toca su foto y luego sus 3 emojis en orden.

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
  const { datos, error, recargar } = useConsulta(async () => (await repo.clavesCurso(cursoId)).find((c) => c.estudianteId === estudianteId) ?? null, [cursoId, estudianteId])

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

  if (error && datos === undefined) return <AvisoError alReintentar={recargar} />
  if (datos === undefined) return null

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

// Tarjetas para imprimir y recortar: una por niño (o solo la de uno con ?estudiante=).
export default function TarjetasClaves() {
  const { cursoId } = useSesion()
  const [params] = useSearchParams()
  const solo = params.get('estudiante')
  const { datos, error, recargar } = useConsulta(
    async () => {
      const [estudiantes, claves] = await Promise.all([repo.listarEstudiantes(cursoId), repo.clavesCurso(cursoId)])
      return estudiantes
        .filter((e) => e.activo && (!solo || e.id === solo))
        .map((e) => ({ estudiante: e, clave: claves.find((c) => c.estudianteId === e.id) }))
    },
    [cursoId, solo],
  )

  if (error && !datos) return <AvisoError alReintentar={recargar} />
  if (!datos) return null

  return (
    <>
      <div className="print:hidden">
        <BotonEnlace to="/docente/estudiantes" variante="suave" className="mb-5">← Volver a estudiantes</BotonEnlace>
        <Encabezado
          antetitulo="Estudiantes"
          titulo="Tarjetas de claves"
          descripcion="Imprímelas, recórtalas y entrega a cada niño la suya. Si alguien conoce la clave de otro, genérale una nueva desde su ficha."
          accion={<Boton onClick={() => window.print()}>Imprimir</Boton>}
        />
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
      {datos.length === 0 && <p className="text-tinta-suave">No hay estudiantes activos en este curso.</p>}
    </>
  )
}
