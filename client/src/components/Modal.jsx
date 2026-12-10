import { useEffect } from 'react'

const SIZES = {
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
  // Ocupa toda la ventana (la pantalla del pedido).
  full: 'h-full max-w-none'
}

// closeOnEscape: false para ventanas donde se escribe rápido (el pedido),
// así no se cierran sin querer.
export default function Modal({ title, onClose, children, size = 'md', closeOnEscape = true }) {
  // Cerrar con la tecla Escape.
  useEffect(() => {
    if (!closeOnEscape) return
    function onKey(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, closeOnEscape])

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-carbon/50 sm:items-center ${size === 'full' ? '' : 'sm:p-4'}`}
      onClick={onClose}
    >
      <div
        className={`flex w-full flex-col bg-white ${size === 'full' ? 'max-h-full' : 'max-h-[95vh] rounded-t-lg sm:rounded-lg'} ${SIZES[size]}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-carbon/10 px-5 py-4">
          <h3 className="text-lg text-carbon">{title}</h3>
          <button onClick={onClose} className="p-1 text-carbon/40 hover:text-carbon" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}
