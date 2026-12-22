import React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import { twMerge } from 'tailwind-merge'
const variants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl font-bold text-sm px-4 py-3 transition-colors disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-emerald-800 text-white hover:bg-emerald-900',
        outline: 'border border-slate-200 bg-white hover:bg-emerald-50',
        ghost: 'hover:bg-black/5',
        danger: 'text-red-700 bg-red-50',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)
export function Button({ asChild, variant, className, ...props }) {
  const C = asChild ? Slot : 'button'
  return <C className={twMerge(variants({ variant }), className)} {...props} />
}
