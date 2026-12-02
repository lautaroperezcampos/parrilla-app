# Instalar Don Blas App en la compu de la parrilla

Guía para dejar andando la compu de la caja, la que tiene la impresora de
tickets. La puede seguir una persona o Claude Code: los pasos están escritos
para que se hagan en orden, sin otra información.

**Qué queda andando:** el programa **Don Blas App** con acceso directo en el
escritorio. Abre la app publicada (https://parrilla-app-nine.vercel.app) e
imprime directo en la Hasar, con corte automático. Los datos (ventas, mesas,
stock) están en Supabase, así que aparece todo lo ya cargado.

> Para Claude: preguntale al usuario antes de descargar o instalar cualquier
> cosa. Los carteles de Windows que piden administrador y el inicio de sesión
> en la app los hace el usuario: nunca escribas contraseñas. No toques
> `client/.env` ni uses claves de Supabase: el programa no las necesita.

## 0. Qué hace falta

- Windows 10 u 11, con internet.
- La impresora **Hasar P-HAS-181**, conectada por USB y prendida.
- Para armar el instalador: **Git** y **Node.js** (versión LTS). Para ver si ya
  están: `git --version` y `node --version`. Si falta alguno, se instala desde
  su página oficial (git-scm.com y nodejs.org) o con
  `winget install Git.Git` y `winget install OpenJS.NodeJS.LTS`. Después hay
  que abrir una terminal nueva para que los reconozca.

## 1. Bajar el código

```powershell
cd $HOME\Desktop
git clone https://github.com/lautaroperezcampos/parrilla-app.git
cd parrilla-app\desktop
```

Si la carpeta ya existe, entrar en ella y correr `git pull`.

## 2. Armar el instalador

Dentro de `parrilla-app\desktop`:

```powershell
npm install
node node_modules/electron/install.js
npm run dist
```

- El segundo comando hace falta porque las versiones nuevas de npm no corren
  los scripts de instalación: sin él, no se baja Electron y `npm run dist`
  falla.
- Tarda unos minutos. Al final queda
  `desktop\dist\Don Blas App Setup 1.0.0.exe` (unos 120 MB).

## 3. Instalar el programa

Abrir `desktop\dist\Don Blas App Setup 1.0.0.exe`.

- No pide administrador. Se instala en `%LOCALAPPDATA%\Programs\don-blas-app`
  y crea el acceso **Don Blas App** en el escritorio.
- Si Windows dice "Windows protegió su PC": **Más información → Ejecutar de
  todas formas**. Aparece porque el programa no tiene firma digital paga.

## 4. Instalar la impresora (driver de la Hasar)

1. Ver si ya está instalada: `Get-Printer | Select Name, PortName`. Si aparece
   **POS Printer 203DPI Series** en un puerto `USB00x`, pasar al punto 3.
2. Si no está, bajar el driver oficial: **compania.grupohasar.com → Descargas →
   P-HAS-181 → Driver_W11_181**. Descomprimirlo y correr su instalador. Pide
   administrador: lo acepta el usuario. Elegir el puerto USB donde está la
   impresora (normalmente `USB001`).
3. Imprimir una página de prueba desde Windows, para confirmar que la
   impresora responde.

### Ajustes del driver (opcional)

Don Blas App le manda los tickets a la impresora en su propio idioma
(ESC/POS), con el corte incluido, así que **no usa estos ajustes**. Sirven
solo si alguna vez se imprime desde el navegador (Chrome).

- **Papel:** 80(76) x 297 mm (`psk:PageMediaSize` = `ns0000:Option2`).
- **Corte:** Bandeja / InputBin = **Report[Cut]** (`psk:JobInputBin` =
  `ns0000:Option2`).

Se cambian en Preferencias de impresión de la impresora. Si se hace por
PowerShell, con el PrintTicket de `Get-PrintConfiguration`: hay que cambiar
solo el atributo `name` de la opción y no borrar las propiedades de ancho del
papel. Si se borran, el ticket sale cortado del lado derecho.

## 5. Configurar las impresoras en el programa

1. Abrir **Don Blas App** desde el escritorio.
2. Iniciar sesión con el usuario de siempre. Lo hace el usuario.
3. En el menú, abajo, tocar **Impresoras**. Elegir **POS Printer 203DPI
   Series** en las tres opciones (cuentas, comandas de parrilla y comandas
   de cocina). Si después se suma una
   segunda impresora, por ejemplo una en la cocina, se elige acá.
4. Tocar **Probar** en cada una: tiene que salir un ticket corto y cortarse
   solo.

## 6. Listo: cómo se usa

- Los cambios de la app se ven solos al reabrir el programa, porque abre la
  página publicada. **No hace falta reinstalar.**
- Solo si cambia algo de la carpeta `desktop/`, se vuelve a hacer
  `git pull` y los pasos 2 y 3.
- En celulares y otras compus se sigue usando la página web, con los mismos
  datos.

## Si algo falla

| Problema | Qué hacer |
| --- | --- |
| `npm run dist` dice que falta Electron | Correr `node node_modules/electron/install.js` y repetir. |
| El programa muestra "Sin conexión" | Revisar internet. Reintenta solo cada 10 segundos. |
| "Failed to fetch" al iniciar sesión | El proyecto de Supabase puede estar pausado: entrar a supabase.com con la cuenta del proyecto y tocar **Restore**. |
| **Probar** da error de impresora | Ver que la impresora esté prendida y en `Get-Printer`. Elegirla de nuevo en **Impresoras**. |
| Sale el ticket pero no corta | Ver que en **Impresoras** esté elegida la Hasar y no "Microsoft Print to PDF" u otra. |
| No se puede abrir el programa ("ya está abierto") | Ya hay una ventana abierta: buscarla en la barra de tareas. |
