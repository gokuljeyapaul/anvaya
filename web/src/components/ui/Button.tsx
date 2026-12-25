import type { ReactNode } from 'react'

interface ButtonProps {
  children: ReactNode
  variant?: 'primary' | 'secondary'
  disabled?: boolean
  loading?: boolean
  type?: 'button' | 'submit' | 'reset'
  onClick?: () => void
}

export function Button({ children, variant = 'primary', disabled, loading, type = 'button', onClick }: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant}`}
      disabled={disabled ?? loading}
      aria-busy={loading}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
