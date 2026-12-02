import { useCallback, useEffect, useRef, useState } from 'react'

// Carga datos asíncronos del repositorio y permite recargarlos tras una edición.
// Si la consulta falla, `error` queda con el motivo hasta el próximo acierto.
//
// Nunca hay dos cargas a la vez: si se pide recargar mientras una sigue en camino
// (p. ej. el refresco cada pocos segundos con una red lenta), se deja que esa
// termine y se muestre, y al llegar se pide una sola más. Antes cada recarga
// descartaba la anterior: con una red más lenta que el intervalo, las consultas se
// apilaban en la base y la pantalla no se actualizaba nunca.
export function useConsulta<T>(cargar: () => Promise<T>, deps: unknown[]) {
  const [datos, setDatos] = useState<T | undefined>(undefined)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)
  const enCurso = useRef(false)
  const repetir = useRef(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cargarMemo = useCallback(cargar, deps)

  useEffect(() => {
    // Lo que se pidió antes de esta carga ya lo trae ella.
    let vigente = true
    enCurso.current = true
    repetir.current = false
    cargarMemo()
      .then(
        (d) => {
          if (!vigente) return
          setDatos(d)
          setError(null)
        },
        (e: unknown) => {
          if (vigente) setError(e instanceof Error ? e : new Error(String(e)))
        },
      )
      .finally(() => {
        // Una carga reemplazada (cambiaron las dependencias) ya no manda.
        if (!vigente) return
        enCurso.current = false
        if (repetir.current) setVersion((v) => v + 1)
      })
    return () => {
      vigente = false
    }
  }, [cargarMemo, version])

  // Estable: se puede usar como dependencia de un temporizador sin reiniciarlo en cada render.
  const recargar = useCallback(() => {
    setError(null)
    if (enCurso.current) repetir.current = true
    else setVersion((v) => v + 1)
  }, [])

  return { datos, error, recargar }
}
