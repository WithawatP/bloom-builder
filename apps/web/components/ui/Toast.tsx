'use client';

import { CircleAlert, Check } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

export const TOAST_DURATION_MS = 3000;

type ToastTone = 'default' | 'success' | 'error';
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

type ShowToast = (message: string, options?: { tone?: ToastTone }) => void;

const ToastContext = createContext<ShowToast | null>(null);

/** Ink pill floating bottom-centre, gone after 3s (DESIGN.md §6). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const show = useCallback<ShowToast>((message, options) => {
    const id = nextId.current++;
    setItems((current) => [
      ...current.slice(-2),
      { id, message, tone: options?.tone ?? 'default' },
    ]);
    setTimeout(
      () => setItems((current) => current.filter((item) => item.id !== id)),
      TOAST_DURATION_MS,
    );
  }, []);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="flex max-w-full animate-toast-in items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm text-cloud shadow-ink"
          >
            {item.tone === 'error' && (
              <CircleAlert aria-hidden strokeWidth={2} className="size-4 shrink-0" />
            )}
            {item.tone === 'success' && (
              <Check aria-hidden strokeWidth={2} className="size-4 shrink-0" />
            )}
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
