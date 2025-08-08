
import * as React from 'react'
import { cn } from '@/lib/utils'
export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {}
export const Label: React.FC<LabelProps> = ({className, ...props}) => <label className={cn('label', className)} {...props} />
export default Label
