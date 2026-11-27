import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Gabungkan class Tailwind dengan aman (class yang bertabrakan akan diganti).
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
