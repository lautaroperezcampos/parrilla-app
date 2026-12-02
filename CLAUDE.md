# Don Blas App

App de gestión de la Parrilla & Parador Don Blas: mesas, pedidos, ventas, caja, stock, gastos,
reportes y tickets. El detalle está en `README.md`.

- `client/`: la app web (React + Vite + Tailwind), publicada en Vercel.
- `supabase/`: base de datos (esquema, migraciones numeradas y datos de la carta).
- `desktop/`: programa de escritorio (Electron) que abre la app publicada e imprime directo en la
  impresora de tickets (ESC/POS, con corte).

**Si te piden instalar la app en la compu de la parrilla (o "la app de escritorio"), seguí
`INSTALAR_PARRILLA.md` paso a paso.**

Reglas:
- El usuario y su familia hablan en castellano rioplatense: respondé igual, simple y sin jerga.
- Nunca uses ni muestres la clave secreta (service_role) de Supabase. No subas `.env` ni `.claude/`.
- Commit y push solo cuando el usuario lo apruebe.
- Si un cambio necesita una migración SQL nueva, primero la corre el usuario en Supabase y después
  se sube el código.
