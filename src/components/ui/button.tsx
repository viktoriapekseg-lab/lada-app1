
import * as React from 'react'
import { cn } from '@/lib/utils'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default'|'secondary'|'destructive'
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button({className, variant='default', ...props}, ref){
  const v = variant==='secondary' ? 'btn btn-secondary' : variant==='destructive' ? 'btn btn-danger' : 'btn'
  return <button ref={ref} className={cn(v, className)} {...props} />
})
export default Button
