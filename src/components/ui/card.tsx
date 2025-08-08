
import * as React from 'react'
import { cn } from '@/lib/utils'

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({className, ...props}) => <div className={cn('card', className)} {...props} />
export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({className, ...props}) => <div className={cn('card-header', className)} {...props} />
export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({className, ...props}) => <div className={cn('card-content', className)} {...props} />
export const CardTitle: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({className, ...props}) => <div className={cn('card-title', className)} {...props} />
