import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icono, type NombreIcono } from './Icono.tsx'

// Piezas de interfaz con el estilo del prototipo «Aula» (Canva).

type Variante = 'primario' | 'secundario' | 'suave'

const VARIANTES: Record<Variante, string> = {
  primario: 'bg-menta-oscuro text-white shadow-[inset_0_-3px_0_rgb(0_0_0/0.18)] hover:bg-menta',
  secundario: 'bg-marino text-white hover:bg-marino-claro',
  suave: 'bg-celeste-fondo text-tinta hover:bg-[#d5e7f7]',
}

const base = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50'

export function Boton({ variante = 'primario', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante }) {
  return <button className={`${base} ${VARIANTES[variante]} ${className}`} {...props} />
}

export function BotonEnlace({ to, variante = 'primario', children, className = '' }: { to: string; variante?: Variante; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={`${base} ${VARIANTES[variante]} ${className}`}>
      {children}
    </Link>
  )
}

export function Antetitulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.14em] text-menta-oscuro ${className}`}>{children}</p>
}

export const claseTarjeta = 'rounded-3xl border border-borde bg-white shadow-[0_8px_24px_-12px_rgb(23_58_94/0.18)]'

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${claseTarjeta} p-6 ${className}`}>{children}</div>
}

export function IconoCaja({ nombre, className = '' }: { nombre: NombreIcono; className?: string }) {
  return (
    <span className={`grid size-12 place-items-center rounded-2xl bg-celeste-fondo text-marino ${className}`}>
      <Icono nombre={nombre} className="size-6" />
    </span>
  )
}

export function Encabezado({ antetitulo, titulo, descripcion, accion }: { antetitulo: string; titulo: string; descripcion?: string; accion?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-4">
      <div className="flex-1">
        <Antetitulo>{antetitulo}</Antetitulo>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-tinta">{titulo}</h1>
        {descripcion && <p className="mt-1 text-tinta-suave">{descripcion}</p>}
      </div>
      {accion}
    </div>
  )
}

export function Campo({ etiqueta, error, children }: { etiqueta: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-tinta">{etiqueta}</span>
      {children}
      {error && <span className="mt-1 block text-sm text-[#b42318]">{error}</span>}
    </label>
  )
}

export const claseEntrada = 'w-full rounded-xl border border-borde bg-white px-3.5 py-2.5 text-tinta placeholder:text-tinta-suave focus:border-menta focus:outline-none focus:ring-2 focus:ring-menta/30'

// Aviso de consulta fallida en el panel docente, con opción de reintentar.
export function AvisoError({ alReintentar }: { alReintentar: () => void }) {
  return (
    <Tarjeta className="flex flex-wrap items-center gap-4">
      <IconoCaja nombre="reintentar" className="bg-[#fdf1e4] text-[#9a4d00]" />
      <div className="min-w-0 flex-1">
        <h2 className="font-bold text-tinta">No se pudieron cargar los datos</h2>
        <p className="text-sm text-tinta-suave">Revisa la conexión a internet. Si la sesión venció, vuelve a iniciarla.</p>
      </div>
      <Boton onClick={alReintentar} variante="secundario">
        <Icono nombre="reintentar" /> Reintentar
      </Boton>
    </Tarjeta>
  )
}

export function FondoAula({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[radial-gradient(circle_at_12%_85%,#dcebfb_0,transparent_45%),radial-gradient(circle_at_85%_10%,#dff5ea_0,transparent_40%)] bg-fondo">
      {children}
    </div>
  )
}

const ENFOCABLES = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Cuadro de diálogo accesible: al abrir lleva el foco adentro (al campo con
// autoFocus o al cuadro mismo), Tab no sale de él y al cerrar el foco vuelve a
// donde estaba. El cuadro debe tener tabIndex={-1}. Escape lo maneja cada cuadro.
export function useDialogo<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const nodo = ref.current
    if (!nodo) return
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!nodo.contains(document.activeElement)) nodo.focus()
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const lista = [...nodo.querySelectorAll<HTMLElement>(ENFOCABLES)]
      if (lista.length === 0) return e.preventDefault()
      const [primero, ultimo] = [lista[0], lista[lista.length - 1]]
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === nodo)) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      if (previo?.isConnected) previo.focus()
    }
  }, [])
  return ref
}

export const claseMenu = 'grid min-w-56 gap-0.5 rounded-2xl border border-borde bg-white p-1.5 shadow-[0_16px_32px_-12px_rgb(23_58_94/0.3)]'
export const claseItemMenu = 'flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-tinta hover:bg-fondo disabled:opacity-50'

// Menú que se despliega bajo un botón. Se cierra al tocar fuera, con Escape o
// cuando una opción llama a `cerrar`. El botón lo dibuja quien lo usa (con su
// aria-expanded); la lista recibe `cerrar` para cerrarse al elegir.
export function Desplegable({
  boton,
  children,
  alinear = 'izquierda',
  className = '',
}: {
  boton: (p: { abierto: boolean; alternar: () => void }) => ReactNode
  children: (cerrar: () => void) => ReactNode
  alinear?: 'izquierda' | 'derecha' | 'centro'
  className?: string
}) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!abierto) return
    const alTocar = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierto])
  const lado = { izquierda: 'left-0', derecha: 'right-0', centro: 'left-1/2 -translate-x-1/2' }[alinear]
  return (
    <span ref={caja} className={`relative inline-flex ${className}`}>
      {boton({ abierto, alternar: () => setAbierto((x) => !x) })}
      {abierto && (
        <div role="menu" className={`absolute top-full z-30 mt-1.5 ${lado} ${claseMenu}`}>
          {children(() => setAbierto(false))}
        </div>
      )}
    </span>
  )
}