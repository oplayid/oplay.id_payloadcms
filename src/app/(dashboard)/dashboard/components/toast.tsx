'use client'

import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react'

type Tone = 'success' | 'error'
type Toast = { id: number; message: string; tone: Tone }

const ToastContext = createContext<{
  notify: (message: string, tone?: Tone) => void
} | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const locale = useAppLocale()
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback(
    (message: string, tone: Tone = 'success') => {
      const id = Date.now() + Math.random()
      setToasts((current) => [...current, { id, message, tone }])
      setTimeout(() => dismiss(id), 4500)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-border bg-white p-3 shadow-lg"
            key={toast.id}
            role="status"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}
            <p className="flex-1 text-sm">{toast.message}</p>
            <button
              aria-label={translate(locale, 'dashboard.toast.closeNotification')}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted"
              onClick={() => dismiss(toast.id)}
              type="button"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) {
    throw new Error('useToast must be used inside ToastProvider')
  }
  return value
}
