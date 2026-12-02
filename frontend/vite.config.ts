/// <reference types="vitest/config" />
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'

// Con qué commit y cuándo se compiló: el patio lo dice en la consola para
// comparar versiones entre computadores. Dentro de Docker no hay git: la fecha
// basta para ver si la imagen quedó vieja.
function versionApp() {
  let commit = process.env.VITE_COMMIT ?? 'sin-git'
  try {
    commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    // Sin git: se queda con VITE_COMMIT o «sin-git».
  }
  const fecha = new Date().toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })
  return `${commit} (compilada ${fecha})`
}

// https://vite.dev/config/
export default defineConfig({
  define: { __VERSION_APP__: JSON.stringify(versionApp()) },
  css: {
    // Prevent loading unrelated PostCSS configurations from parent directories.
    postcss: { plugins: [] },
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  test: {
    // Los tests leen migraciones, imágenes y pantallas con import.meta.glob; la
    // caché de módulos de Vitest guardaba la lista de archivos y no veía los nuevos.
    fsModuleCache: false,
  },
})
