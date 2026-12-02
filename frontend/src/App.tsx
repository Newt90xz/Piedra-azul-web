import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProveedorSesion } from './app/Sesion.tsx'
import Inicio from './paginas/Inicio.tsx'
import Entrada from './paginas/alumno/Entrada.tsx'
import Emocion from './paginas/aula/Emocion.tsx'
import MiInicio from './paginas/aula/MiInicio.tsx'
import { NinoShell } from './ui/nino.tsx'

// Las páginas de la docente se cargan aparte (ver paginas/docente/index.ts):
// el niño parte antes y su computador no procesa código que no usa.
const docente = () => import('./paginas/docente/index.ts')
const AvanceCurso = lazy(() => docente().then((m) => ({ default: m.AvanceCurso })))
const Entrar = lazy(() => docente().then((m) => ({ default: m.Entrar })))
const Estudiantes = lazy(() => docente().then((m) => ({ default: m.Estudiantes })))
const FichaEstudiante = lazy(() => docente().then((m) => ({ default: m.FichaEstudiante })))
const NuevoEstudiante = lazy(() => docente().then((m) => ({ default: m.NuevoEstudiante })))
const LayoutDocente = lazy(() => docente().then((m) => ({ default: m.LayoutDocente })))
const Panel = lazy(() => docente().then((m) => ({ default: m.Panel })))
const Salas = lazy(() => docente().then((m) => ({ default: m.Salas })))
const TarjetasClaves = lazy(() => docente().then((m) => ({ default: m.TarjetasClaves })))

export default function App() {
  return (
    <ProveedorSesion>
      <BrowserRouter>
        {/* Mientras llega el área docente se ve la página vacía, como cuando aún se revisa la sesión. */}
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Inicio />} />

            <Route path="/docente/entrar" element={<Entrar />} />
            <Route path="/docente" element={<LayoutDocente />}>
              <Route index element={<Panel />} />
              <Route path="estudiantes" element={<Estudiantes />} />
              <Route path="estudiantes/nuevo" element={<NuevoEstudiante />} />
              <Route path="estudiantes/:id" element={<FichaEstudiante />} />
              <Route path="claves" element={<TarjetasClaves />} />
              <Route path="avance" element={<AvanceCurso />} />
              <Route path="salas" element={<Salas />} />
            </Route>

            <Route path="/alumno" element={<Entrada />} />
            {/* El niño no elige actividad: su inicio muestra lo que le asignó la docente. */}
            <Route path="/aula" element={<Navigate to="/alumno" replace />} />
            <Route path="/aula/:id" element={<NinoShell />}>
              <Route index element={<MiInicio />} />
              <Route path="emocion" element={<Emocion />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ProveedorSesion>
  )
}
