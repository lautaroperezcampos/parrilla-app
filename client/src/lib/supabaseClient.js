import { createClient } from '@supabase/supabase-js'

// Estas dos variables se leen del archivo .env (ver .env.example).
// Nunca hay que escribir la URL o la clave directamente acá:
// así el mismo código funciona en desarrollo local y en Vercel,
// cada uno con sus propias variables de entorno.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Si faltan, la app muestra un aviso en vez de quedar en blanco.
export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// La sesión se guarda solo mientras la pestaña o la app de escritorio estén
// abiertas: al cerrarlas se cierra la sesión y la próxima vez hay que poner
// la contraseña de nuevo. Recargar la página no la cierra.
function sessionStore() {
  try {
    return window.sessionStorage
  } catch {
    return undefined
  }
}

// Borra sesiones viejas que quedaron guardadas de forma permanente.
try {
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith('sb-') && key.endsWith('-auth-token')) window.localStorage.removeItem(key)
  }
} catch {
  // sin acceso al almacenamiento: no hay nada que borrar
}

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { storage: sessionStore(), persistSession: true } })
  : null
