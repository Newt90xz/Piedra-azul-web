// Área de la docente en un solo trozo que App.tsx carga recién al entrar a
// /docente: el computador del niño no descarga ni procesa formularios, informes
// ni paneles que nunca usa. Todo junto para que, una vez cargado, moverse entre
// las páginas de la docente no vuelva a esperar.
export { default as AvanceCurso } from './AvanceCurso.tsx'
export { default as TarjetasClaves } from './Claves.tsx'
export { default as Entrar } from './Entrar.tsx'
export { default as Estudiantes } from './Estudiantes.tsx'
export { default as FichaEstudiante, NuevoEstudiante } from './FichaEstudiante.tsx'
export { default as LayoutDocente } from './LayoutDocente.tsx'
export { default as Panel } from './Panel.tsx'
export { default as Salas } from './Salas.tsx'
