# Loglem

[English](README.md) | [Italiano](README.it.md) | [Français](README.fr.md) | [Español](README.es.md) | [Português](README.pt.md) | [Deutsch](README.de.md)

**Un solo lugar para los registros de tu servidor: dónde están, cuánto ocupan y cuánto tiempo se guardan.**

Loglem lee tus registros, los copia en un archivo donde se puede buscar y borra las copias cuando pasa el tiempo que elegiste. Usas una página web o un menú en el terminal. Sin archivos de configuración.

> **Estado: en desarrollo (beta).** Funciona y está probado en macOS. En Linux se ha probado con journald, Podman, logrotate, Caddy y el servicio systemd. Las versiones se publican automáticamente y son experimentales. Consulta los [límites](docs/es/limitations.md).
>
> - **Antes de usarlo.** Se recomienda probarlo primero en una máquina de pruebas y hacer una copia de seguridad.
> - **Borrado de archivos.** Activarlo es irreversible. Como Loglem aún está en fase de pruebas, se recomienda probar sus funciones en una máquina de pruebas, o valorarlo bien antes de activar el borrado.
> - **Sin garantía.** Software libre con licencia MIT, ofrecido «tal cual», sin garantías de ningún tipo. Quien lo usa lo hace bajo su propia responsabilidad: los autores no responden de pérdidas de datos ni de daños.
> - **No es asesoramiento legal.** Las herramientas para datos personales ayudan, pero no hacen cumplir las normas a nadie y se basan en lo que circula por internet. Las decisiones siguen siendo de quien lo usa.

## Contenido

- [Por qué Loglem](#por-qué-loglem)
- [Qué lee](#qué-lee)
- [Limpieza segura de los archivos originales](#limpieza-segura-de-los-archivos-originales)
- [Inicio rápido](#inicio-rápido)
- [Instalación](#instalación)
- [Documentación](#documentación)
- [Licencia](#licencia)

## Por qué Loglem

Los registros se acumulan en muchos sitios. Nadie recuerda dónde están, cuánto pesan ni cuándo borrarlos.

- **Lo ves todo.** Una lista: cada fuente, dónde está, su tamaño, su estado.
- **Eliges cuánto tiempo.** 28 días, 6 meses, 2 años, por fuente. Las copias viejas desaparecen solas.
- **Puedes buscar.** Texto, fechas, IP, ruta, código de respuesta. También después de rotar el archivo o quitar el contenedor. Las líneas nuevas aparecen en directo.
- **Es pequeño.** Un programa de unos 4 MB. Unos 5 MB de RAM (medidos en Linux). El archivo ocupa cerca de una décima parte de los registros originales. Sin servidor de base de datos, sin cuenta, sin nube. Tus registros se quedan en tu máquina. [Mediciones (en inglés)](docs/performance.md).
- **Es seguro por defecto.** Los archivos originales solo se leen. Borrarlos es opcional y está controlado (mira abajo).
- **Es sencillo.** Una página web, un menú de terminal que funciona por SSH y comandos para scripts.
- **Te dice qué falla.** Una fuente parada, un hueco en los registros, un disco lleno: lo ves, y `loglem check` avisa a tu monitor.
- **Ayuda con los datos personales.** Enmascara IP, borra o exporta las líneas de una persona, mira quién consultó los registros. Consulta [privacidad](docs/es/privacy.md).

## Qué lee

| Fuente | Notas |
|---|---|
| Carpetas y archivos de texto `.log` | También archivos rotados, también `.gz` (el historial se importa una vez, nunca duplicado). |
| Servidores web, bases de datos, correo, SSH, cron… | Reconocidos por sus recetas en `src/recipes/`: Nginx, Apache, Caddy, Traefik, HAProxy, PostgreSQL, MySQL y otros. Añadir uno es un solo archivo. |
| Podman, Docker | Un contenedor, o por nombre mediante el journal. |
| Kubernetes | Un pod, o todos los pods de una aplicación. |
| Journal de Linux | Todo, o algunos servicios, programas o niveles de gravedad. |

## Limpieza segura de los archivos originales

Desactivada por defecto. Si la activas para una fuente, Loglem borra un archivo terminado solo después de esta comprobación:

1. **Copia** el archivo en su archivo.
2. **Compara la copia con el original, byte a byte.** Si falta una línea, caducó o cambió, se detiene.
3. Espera a que nadie haya modificado el archivo durante **24 horas**.
4. Solo entonces borra el original.

El archivo en el que un programa todavía escribe nunca se toca. Si falla un paso, el original se queda donde está. Vale para los archivos rotados de cualquier programa y para carpetas de archivos terminados.

## Inicio rápido

Después de la [instalación](#instalación):

```sh
loglem                                  # menú en el terminal
loglem discover                         # busca los registros en la configuración de los programas conocidos
loglem source add-folder --name web --path /srv/example/logs --days 28
loglem collect
loglem search --source web --text '/login' --from 2026-11-01
loglem web                              # lee y abre la página web (muestra la dirección)
```

Para seguir tras cerrar el terminal (Linux: systemd, macOS: launchd):

```sh
loglem service install --start
```

El menú y la página web están en italiano. Más en [Usar Loglem](docs/es/usage.md).

## Instalación

> **Software en beta.** Loglem se ofrece «tal cual», sin garantía de ningún tipo. Lo usas bajo tu propio riesgo: los autores no asumen ninguna responsabilidad por pérdidas de datos o daños. Pruébalo primero en una máquina de prueba y haz una copia de seguridad.

Descarga el archivo para tu sistema desde la pestaña **Releases**. En cada cambio se publica una versión nueva automáticamente, así que la más reciente está arriba.

| Sistema | Archivo |
|---|---|
| Windows 10/11, 64 bits | `Loglem-Setup-<versión>-x64.exe` (instalador clásico) |
| Debian, Ubuntu y derivadas | `loglem_<versión>_amd64.deb` o `loglem_<versión>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE y derivadas | `loglem-<versión>-1.x86_64.rpm` o `loglem-<versión>-1.aarch64.rpm` |
| Otros Linux | `loglem-<versión>-x86_64-unknown-linux-gnu.tar.gz` o `…-aarch64-unknown-linux-gnu.tar.gz` |
| macOS | Sin descarga: [compílalo en tu Mac](#macos-compílalo-en-tu-mac) |

Los paquetes de Linux necesitan glibc 2.34 o posterior (Debian 12, Ubuntu 22.04, RHEL 9 o más nuevos). Las actualizaciones, los sellos de tiempo y `loglem tail --server` usan el comando `curl` del sistema.

**Debian, Ubuntu, Fedora, RHEL.**

```sh
sudo apt install ./loglem_<versión>_amd64.deb       # Debian, Ubuntu
sudo dnf install ./loglem-<versión>-1.x86_64.rpm    # Fedora, RHEL, Rocky
```

**Otros Linux.** Extrae el `.tar.gz` y ejecuta `sh install.sh`. Todo queda en `~/Loglem`: el programa y una carpeta `data/`. El instalador no inicia ningún servicio.

**Windows.** Ejecuta el instalador y sigue el asistente. Puede añadir `loglem` al `PATH` y crea entradas en el menú Inicio. El instalador no está firmado con un certificado de pago, así que Windows SmartScreen puede mostrar «Windows protegió su PC»: elige **Más información** y luego **Ejecutar de todas formas**. El comando de servicio existe solo en Linux y macOS; en Windows usa `loglem serve`.

**Comprobar la descarga (opcional).** `SHA256SUMS` lista la huella de cada archivo. Si la versión tiene `SHA256SUMS.sig`, compruébalo con la clave pública del editor (`release-public.pem`), obtenida por un canal independiente:

```sh
sha256sum --check --ignore-missing SHA256SUMS
openssl pkeyutl -verify -pubin -inkey release-public.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

### macOS: compílalo en tu Mac

No hay un paquete de macOS ya preparado. Apple deja ejecutar sin avisos un programa descargado solo si el desarrollador lo firma y lo notariza con una cuenta de Apple Developer de pago, y Loglem es un proyecto libre que no la tiene. Un programa que compilas tú en tu Mac no se bloquea.

Necesitas las herramientas de línea de comandos de Xcode, Rust y Git (unos 10 minutos la primera vez):

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
git clone https://github.com/danielegithub/Loglem.git
cd Loglem
cargo build --release
sudo install -m 755 target/release/loglem /usr/local/bin/loglem
loglem self-check
```

Después ejecuta `loglem`. Para que siga funcionando al cerrar la terminal usa `loglem service install --start` (launchd). Para actualizar, ejecuta `git pull` y de nuevo los tres últimos comandos. Para compilarlo para otros sistemas, consulta [CONTRIBUTING.md](CONTRIBUTING.md).

**En un contenedor.** Constrúyelo con `podman build -t loglem -f Containerfile .` y ejecútalo montando una carpeta de registros. Consulta [Usar Loglem](docs/es/usage.md#11-en-un-contenedor).

## Documentación

[English](docs/usage.md) | [Italiano](docs/it/usage.md) | [Français](docs/fr/usage.md) | [Español](docs/es/usage.md) | [Português](docs/pt/usage.md) | [Deutsch](docs/de/usage.md)

| Página | Qué contiene |
|---|---|
| [Usar Loglem](docs/es/usage.md) | Pocos pasos para todo |
| [Comandos](docs/es/cli.md) | Todos los comandos |
| [Datos personales y modo prueba](docs/es/privacy.md) | Herramientas RGPD, borrado, exportación, registro de accesos, días sellados |
| [Si Loglem se detiene](docs/es/stopping.md) | Qué pierdes y qué hace Loglem |
| [Límites](docs/es/limitations.md) | Lo que no hace o no promete |

## Licencia

[MIT](LICENSE). El texto completo de la exclusión de garantía está en el archivo LICENSE.
