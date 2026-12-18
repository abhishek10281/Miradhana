"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface ToastItem {
  id: number;
  message: string;
  undo?: () => void;
}

const Ctx = createContext<(newToast: Omit<ToastItem, "id">) => void>(() => {});

/** Brief, non-blocking confirmation with an optional Undo. One toast at a time; 6s, paused while hovered or focused. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paused = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const arm = useCallback(() => {
    clear();
    timer.current = setTimeout(() => {
      if (!paused.current) setToast(null);
    }, 6000);
  }, []);

  const show = useCallback(
    (newToast: Omit<ToastItem, "id">) => {
      setToast({ ...newToast, id: Date.now() });
      arm();
    },
    [arm],
  );

  useEffect(() => clear, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div
            className="toast"
            key={toast.id}
            onMouseEnter={() => (paused.current = true)}
            onMouseLeave={() => {
              paused.current = false;
              arm();
            }}
            onFocus={() => (paused.current = true)}
            onBlur={() => {
              paused.current = false;
              arm();
            }}
          >
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="toast-btn"
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                  clear();
                }}
              >
                Undo
              </button>
            )}
            <button type="button" className="toast-x" aria-label="Dismiss" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

/** Show a toast (optionally with an Undo action) from any component under the toast provider. */
export const useToast = () => useContext(Ctx);
