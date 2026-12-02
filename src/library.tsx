import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Tone } from './core/types'
import ButtonControl from '@mui/material/Button'
import Chip from '@mui/material/Chip'

const classes = (primary: boolean, existing?: string) => ['app-button', primary ? 'primary' : 'secondary', existing ?? ''].join(' ')
type ButtonProps = Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick' | 'disabled' | 'aria-label' | 'className'> & {
  primary?: boolean
  children: ReactNode
  'data-testid'?: string
  'data-vid'?: string
  'data-record-id'?: string
  title?: string
}

export function Button({ primary = false, className, children, ...props }: ButtonProps) {
  return <ButtonControl {...props} variant={primary ? "contained" : "outlined"} className={classes(primary, className)}>{children}</ButtonControl>
}

type StatusPillProps = {
  tone?: Tone
  children: ReactNode
  className?: string
  'data-testid'?: string
  'data-signable'?: string
}
export function StatusPill({ tone = 'neutral', children, className, ...dataProps }: StatusPillProps) {
  return <Chip size="small" className={['pill', tone, className ?? ''].join(' ')} label={children} {...dataProps} />
}

export function LibraryRoot({ children }: { children: ReactNode }) {
  return <>{children}</>
}
