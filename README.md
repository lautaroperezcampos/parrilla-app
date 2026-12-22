# Don Blas App

Sistema de gestión para la Parrilla & Parador "Don Blas": mesas y pedidos,
ventas, gastos, stock, proveedores, caja y reportes. Funciona en la compu,
la tablet y el celular, y todos los dispositivos ven los mismos datos al
instante.

---

## Con qué está hecha

### Lenguajes

| Lenguaje | Dónde se usa | Para qué |
|---|---|---|
| **JavaScript** (con **JSX**) | `client/src/` | Todo lo que se ve y se toca en la app: pantallas, botones, formularios. JSX es JavaScript que permite escribir la estructura de la pantalla parecido a HTML. |
| **SQL** (PostgreSQL) | `supabase/` | La base de datos: las tablas, las reglas de seguridad y las operaciones importantes (cobrar, abrir y cerrar caja, mover stock, reportes), que se hacen dentro de la base para que nunca queden a medias. |
| **HTML y CSS** | `client/index.html`, `client/src/index.css` | La página base donde se carga la app y los estilos generales. |

### Programas y servicios

| Programa / servicio | Para qué sirve |
|---|---|
| **React** | Librería para armar la interfaz con pantallas y componentes reutilizables (por ejemplo, la misma ventana de pedido se usa en Mesas y en Ventas). |
| **Vite** | Herramienta que corre la app en la compu mientras se programa (`npm run dev`) y la empaqueta lista para publicar (`npm run build`). |
| **Tailwind CSS** | Sistema de estilos: colores, tamaños y la adaptación al celular se escriben con clases cortas, con la paleta propia de la parrilla (carbón, brasa, crema). |
| **React Router** | Maneja las secciones de la app (`/mesas`, `/ventas`, `/caja`...) sin recargar la página. |
| **Recharts** | Dibuja los gráficos del Dashboard y de Reportes. |
| **jsPDF** | Arma los reportes en PDF (hoja A4) de Reportes. |
| **Supabase** | Servicio en la nube que da la base de datos **PostgreSQL**, el **login** de usuarios y las actualizaciones **en tiempo real** (las mesas se actualizan solas en todos los dispositivos). |
| **Vercel** | Publica la app en internet (`parrilla-don-blas.vercel.app`). Cada vez que se sube un cambio a GitHub, la actualiza sola. |
| **GitHub** | Guarda el código y el historial de cambios. Es de donde Vercel toma la app para publicarla. |
| **Node.js y npm** | Necesarios en la compu para instalar las librerías (`npm install`) y correr Vite. No se usan en la app publicada. |
| **Git** | Programa para registrar los cambios del código y subirlos a GitHub (`git commit`, `git push`). |

### Cómo se conecta todo

```
Celular / compu (navegador)
        │  abre la app desde
        ▼
     Vercel  ◄── toma el código de ── GitHub
        │
        │  la app lee y guarda datos en
        ▼
    Supabase (login + base de datos PostgreSQL)
```

### Organización de las carpetas

- `client/` — la app (React).
  - `src/pages/` — una pantalla por sección (Mesas, Ventas, Caja...).
  - `src/components/` — partes reutilizables (ventanas, gráficos, filtros).
  - `src/lib/api/` — todo lo que habla con la base de datos.
  - `public/logo.png` — el logo.
- `supabase/` — la base de datos.
  - `schema.sql` — tablas iniciales.
  - `migrations/002_app_completa.sql` — cobros, caja, reportes y seguridad (login).
  - `migrations/003_comandas.sql` — comandas para parrilla y cocina.
  - `migrations/004_descuentos.sql` — descuentos y recargos en los pedidos.
  - `migrations/005_debito_credito_y_plano.sql` — débito/crédito y plano de mesas.
  - `migrations/006_borrar_mesas.sql` — borrar mesas sin perder el historial de ventas.
  - `migrations/010_anular_con_caja_cerrada.sql` — anular ventas aunque la caja ya se haya cerrado.
  - `migrations/011_gastos_sin_pagar.sql` — gastos pagados y sin pagar (Gastos va aparte de las ventas).
  - `datos/carta_don_blas.sql` — carga los productos de la carta.

---

## Puesta en marcha (una sola vez)

> Si ya tenías la app andando con `schema.sql`, arrancá desde el **Paso A**.
> Si es una instalación nueva, primero corré `schema.sql` en el SQL Editor
> de Supabase y después seguí con el Paso A.

### Paso A — Crear el usuario para entrar a la app

1. En Supabase, menú **Authentication → Users → Add user → Create new user**.
2. Email: **parrilla@donblas.app** (tiene que ser exactamente ese). Poné la
   contraseña y marcá **Auto Confirm User**.
3. En la app se entra **solo con la contraseña**: todos (dueño, encargado,
   mozos) usan la misma. Para cambiarla: Authentication → Users → esa cuenta
   → cambiar contraseña (o borrar la cuenta y crearla de nuevo con el mismo
   email). El email está en `client/src/pages/Login.jsx` (`LOGIN_EMAIL`).

### Paso B — Cerrar el registro público (MUY IMPORTANTE)

Menú **Authentication → Sign In / Providers** (en algunas versiones,
**Settings**) → desactivá **Allow new users to sign up** → **Save**.

Si no lo desactivás, cualquiera que encuentre la app podría crearse una
cuenta y ver o modificar todo.

### Empezar de cero (borrar los datos de prueba)

En el SQL Editor correr `supabase/mantenimiento/empezar_de_cero.sql`. Borra
ventas, pedidos, gastos, cajas y movimientos de stock, y deja el stock en 0.
La carta, las mesas y los proveedores quedan. **No se puede deshacer.**

### Paso C — Correr la migración

1. **SQL Editor → New query**.
2. Pegá todo el contenido de `supabase/migrations/002_app_completa.sql` y
   apretá **Run**. Tiene que decir "Success".
3. Desde ese momento, sin iniciar sesión no se puede leer ni escribir nada.

### Paso D — Publicar

```
git add .
git commit -m "App completa"
git push
```

Vercel actualiza la app sola en uno o dos minutos. Entrá con el usuario
del Paso A.

### Probar en la compu (opcional)

```
cd client
npm install
npm run dev
```

Y abrí `http://localhost:5173`. El archivo `client/.env` tiene que tener
`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (ver `.env.example`).

---

## Cómo se usa en el día a día

1. **Al abrir: Caja → Abrir caja** con el efectivo de cambio. Sin la caja
   abierta se pueden tomar pedidos, pero no cobrar.
2. **Mesas:** tocá una mesa libre para abrirla y cargá los productos.
   Cambiá el estado (en preparación, listo, pidió la cuenta) para que
   todos vean cómo va cada mesa. **Cobrar** pide el medio de pago, descuenta
   el stock y libera la mesa.
3. **Ventas → Venta de mostrador** para lo que se vende sin mesa (para
   llevar, bebidas sueltas). Desde el listado se puede ver el detalle y
   **anular** una venta cobrada por error, cuando sea (aunque la caja ya se
   haya cerrado: el cierre guardado no cambia, pero deja de contar en las
   ventas y los reportes).
4. **Gastos:** va aparte, no se mezcla con las ventas, la caja ni los
   reportes. Se anota el local, el total y si se pagó o se debe. Los que se
   deben quedan arriba con los días que van sin pagar, hasta que se toca
   "Pagado". Se puede imprimir un ticket con los gastos de un día y todo lo
   que se debe.
5. **Al cerrar: Caja → Cerrar caja**, poniendo **todo sumado**: el efectivo
   de la caja + lo de Mercado Pago / transferencias + débito + crédito. Se
   compara con efectivo inicial + todas las ventas. La app muestra si sobra o falta plata, imprime el ticket de cierre y
   lo guarda en el historial.
6. **Dashboard** para el resumen del día y **Reportes** para ver cualquier
   período: ventas, lo más vendido, medios de pago y margen.

### Plano de mesas

En **Mesas** se puede ver el **Plano** (cada zona es un recuadro con las
mesas adentro, del color de su estado) o la **Lista**. Con **Acomodar mesas**
se arrastra cada mesa a su lugar real; se guarda sola al soltarla.

En **Administrar mesas** se agregan mesas, se cambia el número, los lugares
y la zona de cada una (se guarda al salir del casillero o con Enter), y se
**borran**. Una mesa con un pedido abierto no se puede borrar hasta cobrarlo
o cancelarlo; las ventas viejas de una mesa borrada quedan en el historial
con su número. Para tener varias zonas (Salón, Patio...), se escribe la zona
de cada mesa.

### Medios de pago

Al cobrar se elige **Efectivo**, **Transferencia**, **Tarjeta de débito** o
**Tarjeta de crédito**. Si pagan con dos, **Efectivo + transferencia**: se
escribe cuánto en efectivo y la transferencia se completa sola (o al revés).
En la caja, los reportes y la cuenta impresa cada parte suma en su medio de
pago. Al cerrar la caja se cuenta todo junto. Migración 009.

### Reservas

En **Reservas** se anotan las reservas de mesa: día, hora, a nombre de quién,
cuántos son, teléfono, mesa (opcional) y una nota. Se marcan **Llegó** o
**Cancelar**. Las de hoy que faltan llegar se ven arriba en **Mesas**, y en la
vista de lista cada mesa reservada dice a qué hora y de quién. Migración 009.

### Descuentos y recargos

En el pedido, **+ Descuento / recargo** permite elegir descuento o recargo,
por **porcentaje** (ej. 10%) o por **monto fijo** (ej. $2.000). Si después se
agregan o sacan productos, el total se recalcula solo. Se puede quitar con
**Quitar**. Aparece en la cuenta impresa y en el detalle de la venta, y los
reportes y la caja usan el total ya con el ajuste.

**Descuento en un producto solo:** abajo de cada producto del pedido,
**+ descuento** (por % o por $). Ej: los ravioles con 10% menos. En la cuenta
sale abajo de ese producto, así el cliente ve qué tuvo descuento. Si se suben
o bajan las unidades, el descuento en % se recalcula solo; el de $ es para
todo el renglón. Se puede usar junto con el descuento de toda la cuenta
(primero se restan los de cada producto). Migración 007.

### App de escritorio (impresión directa con corte)

En la compu de la caja, la que tiene la impresora de tickets, se usa el
programa **Don Blas App** (carpeta `desktop/`). Abre la misma app publicada en
su propia ventana, pero imprime **directo** en la impresora (comandos
ESC/POS): sale con la letra de la impresora, nítido y **cortado solo**. En
celulares y otras compus se sigue usando la página; los datos son los mismos.

- **Instalar:** correr `desktop/dist/Don Blas App Setup 1.0.0.exe` (no pide
  administrador). Si Windows dice "Windows protegió su PC": **Más información →
  Ejecutar de todas formas** (el programa no tiene firma digital paga).
- **Impresoras:** en el menú, abajo, **Impresoras**: se elige cuál usan las
  cuentas, las comandas de parrilla y las de cocina, con un botón **Probar**.
- **Driver:** la impresora tiene que estar instalada en Windows. Para la Hasar
  P-HAS-181, el driver oficial está en compania.grupohasar.com → Descargas →
  P-HAS-181 (Driver_W11_181).
- **Armar el instalador de nuevo** (solo si cambia `desktop/`):
  `cd desktop`, `npm install`, `node node_modules/electron/install.js`,
  `npm run dist`.
- Los cambios de la app web se ven solos en el programa (abre la página
  publicada); no hace falta reinstalar.

### Resumen y ventas impresas (Reportes)

Se elige el período arriba: los atajos ("Hoy", "Ayer", "7 días"...) o
cualquier fecha **desde / hasta** (ej. del 2 al 4: tres días). Si se ponen
al revés, se acomodan solas. Hay dos reportes y cada uno
sale en dos formatos: **Imprimir ticket** (la impresora de tickets) o
**Descargar PDF (A4)**, un archivo prolijo para guardar en una carpeta o
imprimir en hoja A4 en cualquier impresora común.

- **Resumen del período**: los totales del período (pensado para la
  semana): ventas y ticket promedio, cada turno (Mediodía / Noche), medios de
  pago y lo más vendido.
- **Ventas por día**: cada venta, una por una (hora, mesa, medio de pago,
  total y lo que se pidió), con **un ticket separado por cada día**. En el
  PDF, cada día empieza en una hoja nueva.

Los PDF se guardan con nombre y fecha, por ejemplo
`Don Blas - Resumen 24-11-2026 al 30-11-2026.pdf`. En la app de escritorio
pregunta dónde guardarlo; en el navegador va a Descargas.

**El día va de 4 a 4 de la mañana**: lo cobrado entre las 00:00 y las 04:00
cuenta para el día anterior (en Reportes, Ventas, el Inicio y los PDF), así
la noche no se parte. Turnos: antes de las 17 h es Mediodía y desde las
17 h, Noche (incluye la madrugada).

### Comandas e impresión de tickets

- **Pantalla del pedido:** ocupa toda la ventana y muestra el nombre entero
  de cada producto. La cantidad va en un cuadrito de color (cada número tiene
  su color: 1 naranja, 2 azul, 3 verde...) para repasar el pedido rápido.
- **Mostrador:** en un pedido de mostrador se pone el **nombre o seña** (ej.
  "García, moto roja") y la **hora de retiro**. Salen grandes en la comanda
  ("RETIRA 21:30") y el nombre también en la cuenta. Migración 008.
- **Producto en las dos comandas:** en Stock → Editar → Comanda, la opción
  **Parrilla y cocina** (ej. matambre a la pizza) lo manda a las dos.
- **Logo:** la cuenta sale con el logo de Don Blas arriba.
- **Cierre de caja:** al cerrar la caja sale un ticket con el efectivo
  inicial, las ventas por medio de pago, lo que debería haber, lo
  contado y la diferencia. Se puede reimprimir desde "Cierres anteriores".

- Cada producto tiene **"¿Dónde se prepara?"** (Stock → Editar): **Parrilla**,
  **Cocina** o **No sale en comanda** (bebidas). La migración 003 lo asigna
  solo según la categoría: Parrilla → parrilla; Entradas, Cocina rápida y
  Postres → cocina; el resto (bebidas, vinos) no sale en comanda.
- En el pedido, **Enviar comanda** imprime una comanda para la parrilla y
  otra para la cocina, solo con lo **nuevo** desde la última vez. Si se sacó
  algo que ya se había mandado, sale como **ANULAR**. Al final pregunta si
  salieron bien: con **Aceptar** quedan como enviadas.
- **Comentario por producto:** en el pedido, abajo de cada producto, **+ comentario**
  (ej: Ensalada → "solo lechuga y tomate"). Sale abajo del producto en la
  comanda y en la cuenta. Si se cambia después de mandarlo, la próxima comanda
  lo manda como **CAMBIO**. Un producto con comentario va en su propio renglón:
  si se agrega otro igual, sale aparte (puede pedirse distinto). Migración 007.
- **Imprimir cuenta** imprime el detalle para el cliente, con las bebidas en
  su propio grupo y la leyenda "No válido como factura".
- Las bebidas se cobran en la misma cuenta y se ven en pantalla, pero no
  salen en ninguna comanda.

**Configurar la impresora (una vez, en la compu de la caja):**
1. Conectá la impresora de tickets por USB e instalá su driver. Tiene que
   aparecer en Windows → Configuración → Impresoras.
2. En la app, tocá **Imprimir cuenta**. En la ventana de impresión de Chrome
   elegí esa impresora y, en **Más opciones**: Márgenes **Ninguno**, Escala
   **100**, y destildá **Encabezados y pies de página**. Chrome recuerda la
   configuración para la próxima.
3. Si la impresora es de 58 mm en vez de 80 mm, hay que cambiar el ancho en
   `client/src/lib/print.js`.

**Imprimir sin la ventana de Chrome (recomendado en la compu de la caja):**
1. En Windows → Configuración → Impresoras, poné la Hasar como
   **impresora predeterminada** (y destildá "Permitir que Windows administre
   la impresora predeterminada").
2. Creá un acceso directo en el escritorio: clic derecho → Nuevo → Acceso
   directo, y en la ubicación pegá (en una sola línea):
   `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing https://parrilla-don-blas.vercel.app`
   Nombralo "Don Blas App".
3. Cerrá **todas** las ventanas de Chrome y abrí la app desde ese acceso
   directo. Desde ahí, imprimir sale directo a la Hasar, sin ventana.

Con dos impresoras (parrilla y cocina) conectadas a la misma compu, en cada
comanda se elige la impresora en esa ventana. Para que cada comanda vaya
sola a su impresora sin elegir nada, el próximo paso es instalar un
programa de impresión en esa compu (por ejemplo, QZ Tray).

### Stock

> **Por ahora el control de stock está apagado** (`STOCK_ENABLED = false` en
> `client/src/lib/features.js`): la pantalla se llama **Carta** y solo muestra
> productos y precios, y los productos no descuentan stock al vender
> (migración 009). Para volver a usarlo: poner `true` y marcar en cada
> producto "Descontar stock al vender".

- **Entrada / Salida:** compras sueltas, mermas, vencidos.
- **Ajustar:** cuando contás lo que hay de verdad y querés corregir el número.
- **Historial:** cada movimiento, con la fecha y el motivo.
- "Descontar stock al vender" se desmarca en productos que no se cuentan
  (por ejemplo, una ensalada armada en el momento).
- "Se vende en la carta" se desmarca en insumos (carbón, sal): aparecen en
  stock y en compras, pero no en los pedidos.
- Si se cobra algo que figuraba sin stock, la venta igual se hace (no
  trabamos un cobro) y el producto queda en negativo: es la señal de que
  hay que cargar la compra o ajustar.
