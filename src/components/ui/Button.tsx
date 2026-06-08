'use client'

interface Props {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  size?: 'sm' | 'md'
  disabled?: boolean
  onClick?: () => void
  type?: 'button' | 'submit'
  className?: string
  children: React.ReactNode
}

const variants = {
  primary:
    'bg-[var(--btn-primary-bg)] text-white hover:bg-[var(--btn-primary-bg-hover)] border-transparent shadow-[0_1px_2px_rgba(0,0,0,0.1),0_4px_12px_rgba(139,92,246,0.25)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.1),0_8px_20px_rgba(139,92,246,0.3)] hover:-translate-y-[1px] active:translate-y-0',
  secondary:
    'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-color)] hover:border-[var(--violet-border)] hover:bg-[var(--violet-bg)] active:bg-[var(--violet-bg)]',
  danger:
    'bg-transparent text-[var(--red-text)] hover:bg-[var(--red-bg)] border-[var(--red-border)] hover:border-[var(--red-border)]',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent hover:bg-[var(--bg-card-hover)]',
}

const sizes = {
  sm: 'px-3.5 py-1.5 text-xs',
  md: 'px-5 py-2.5 text-sm',
}

export default function Button({
  variant = 'primary',
  size = 'sm',
  disabled,
  onClick,
  type = 'button',
  className = '',
  children,
}: Props) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border font-medium transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  )
}
