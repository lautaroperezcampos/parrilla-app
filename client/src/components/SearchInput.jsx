import { inputClass } from '../lib/ui.js'

// Buscador con una ✕ para borrar lo escrito de un toque.
// Esc con algo escrito: lo borra.
export default function SearchInput({ value, onChange, placeholder = 'Buscar producto...', className = '', inputRef }) {
  return (
    <div className={`relative ${className}`}>
      <input
        ref={inputRef}
        className={`${inputClass} pr-10`}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && value && (e.stopPropagation(), onChange(''))}
      />
      {value && (
        <button
          type="button"
          onClick={(e) => {
            onChange('')
            e.currentTarget.parentElement.querySelector('input')?.focus()
          }}
          className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-carbon/10 text-sm text-carbon/70 hover:bg-brasa hover:text-white"
          aria-label="Borrar búsqueda"
          title="Borrar"
        >
          ✕
        </button>
      )}
    </div>
  )
}
