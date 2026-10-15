import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react'

export interface Toast {
  id: number
  title: string
  body?: string
  tone: 'info' | 'success' | 'warning' | 'error'
  onOpen?: () => void
}

const ToastContext = createContext<(t: Omit<Toast, 'id'>) => void>(() => {})
let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])
  const push = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = nextId++
      setToasts((ts) => [...ts.slice(-3), { ...t, id }])
      window.setTimeout(() => dismiss(id), 7000)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? CircleCheck : t.tone === 'info' ? Info : TriangleAlert
          return (
            <div key={t.id} className={`toast toast-${t.tone}`}>
              <Icon size={20} aria-hidden />
              <button
                className="toast-body"
                onClick={() => {
                  t.onOpen?.()
                  dismiss(t.id)
                }}
              >
                <strong>{t.title}</strong>
                {t.body && <span>{t.body}</span>}
              </button>
              <button className="icon-button" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
                <X size={16} />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
