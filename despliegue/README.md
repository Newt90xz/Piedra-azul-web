# Instalar Leer para Todos en un colegio (Docker)

Se instala en **un solo equipo** del colegio (el «servidor»: un PC que quede encendido durante
las clases). Las tabletas y PCs de los niños y de la docente no instalan nada: solo abren la
dirección de la app en el navegador.

```
 Tabletas / PCs ──navegador──▶  Equipo servidor (Docker)
                                 ├─ web  (Caddy)   app + proxy inverso, HTTPS
                                 ├─ api  (Node)    /api/voz
                                 └─ voz  (Python)  Pocket-TTS, genera la voz
 Tabletas / PCs ──resultados, salas, avance──▶  Supabase (internet)
```

Los resultados de las actividades se guardan en Supabase: cada navegador los envía directamente,
así que no se pierden si el equipo servidor se apaga. El servidor entrega la app y genera la voz.

## Requisitos del equipo servidor

- Windows 10/11, Linux o macOS, con **Docker Desktop** instalado
  (https://www.docker.com/products/docker-desktop/).
- 8 GB de RAM y ~6 GB libres en disco (la voz usa un modelo de ~1 GB).
- Internet (para Supabase y para descargar las imágenes la primera vez).

## Instalación (Windows)

1. Instalar Docker Desktop y abrirlo hasta que diga *Engine running*.
2. Copiar esta carpeta al equipo.
3. Doble clic en **`iniciar.bat`**. La primera vez abre el archivo `.env` en el Bloc de notas:
   completar `SUPABASE_ANON_KEY`, guardar y cerrar. La primera construcción tarda 5 a 15 minutos.
4. Al terminar abre la app y muestra las direcciones para los demás equipos.

Para detenerla: **`detener.bat`**. Docker Desktop puede configurarse para iniciar con Windows; los
contenedores se levantan solos (`restart: unless-stopped`).

En Linux/macOS: `./iniciar.sh` (o `docker compose up -d --build`).

## Cómo entran los demás equipos

Elegir en `.env` una de estas tres opciones:

| Opción | `.env` | Dirección para los niños | Notas |
|---|---|---|---|
| **A. Solo red del colegio** | `SITIO=:80` | `http://192.168.x.x` (IP del servidor) | Sin HTTPS. Todos deben estar en la misma red. |
| **B. Internet, túnel Cloudflare** | `SITIO=:80` + `CLOUDFLARE_TUNNEL_TOKEN=...` | `https://leer.tudominio.cl` | No hay que tocar el router. Recomendada. |
| **C. Internet, dominio propio** | `SITIO=leer.tudominio.cl` | `https://leer.tudominio.cl` | El router debe reenviar los puertos 80 y 443 al servidor. Caddy saca el certificado solo. |

### Opción B paso a paso (túnel de Cloudflare)

1. Cuenta gratuita en Cloudflare con un dominio agregado.
2. *Zero Trust → Networks → Tunnels → Create a tunnel* (tipo *Cloudflared*). Copiar el token.
3. En el túnel, *Public Hostname*: subdominio `leer`, servicio `HTTP`, URL `web:80`.
4. Pegar el token en `CLOUDFLARE_TUNNEL_TOKEN` y `ORIGEN_PUBLICO=https://leer.tudominio.cl` en `.env`,
   y ejecutar `iniciar.bat` (detecta el token y levanta el túnel).

### IP fija del servidor (opción A)

Con la opción A conviene que el servidor tenga siempre la misma IP: reservarla en el router
(*DHCP reservation*) o configurarla fija en Windows. Si cambia, las tabletas deben usar la nueva.
Si Windows pregunta por el firewall al iniciar Docker, permitir el acceso en redes privadas.

## Voz

La voz (Pocket-TTS) corre en el contenedor `voz`. La primera vez descarga el modelo (queda guardado
en el volumen `modelos-voz`). Sin configuración usa la voz *Lola*. Para la voz clonada:
dejar el archivo `.safetensors` en `despliegue/voz/`, poner su nombre en `VOZ_ARCHIVO` y, si el
modelo lo pide, el token de Hugging Face en `HF_TOKEN` (ver `frontend/scripts/voz/README.md`).

Las frases generadas se guardan en el volumen `cache-voz`: la segunda vez suenan al instante.

## Actualizar

Reemplazar la carpeta por la versión nueva (conservando `.env`) y volver a ejecutar `iniciar.bat`.
Las tabletas toman la versión nueva al recargar la página.

## Problemas comunes

- **«Faltan SUPABASE_URL y SUPABASE_ANON_KEY»** al construir: completar `.env`.
- **El puerto 80 está ocupado** (IIS, Skype, otro servidor): cambiar `PUERTO_HTTP=8080` en `.env`;
  la dirección pasa a ser `http://192.168.x.x:8080`.
- **No hay voz**: `docker compose logs voz`. La primera frase espera a que cargue el modelo.
- **Ver qué está pasando**: `docker compose ps` y `docker compose logs -f`.
