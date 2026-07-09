import { useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastHandle {
  show: (message: string, variant?: ToastVariant) => void;
}

const DISMISS_MS = 2800;

/*
 * A minimal module-scoped toast store. Deliberately not React context: any
 * component can call useToast() without needing a wrapping <Provider>, and
 * <ToastHost/> can be mounted once (in AppShell) independent of route
 * changes — a toast fired just before navigating (e.g. delete → redirect)
 * still renders because the host isn't unmounted with the page that
 * triggered it.
 */
let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof window.setTimeout>>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return toasts;
}

function dismiss(id: number) {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function push(message: string, variant: ToastVariant = "success") {
  const id = nextId++;
  toasts = [...toasts, { id, message, variant }];
  emit();
  timers.set(id, window.setTimeout(() => dismiss(id), DISMISS_MS));
}

/** Fire a transient toast notification from anywhere in the tree. */
export function useToast(): ToastHandle {
  return useMemo(() => ({ show: push }), []);
}

const ICONS: Record<ToastVariant, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

/** Mount once (in AppShell) — renders any active toasts into a fixed corner via a portal. */
export default function ToastHost() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="toast-host" role="status" aria-live="polite" aria-atomic="false">
      {items.map((t) => {
        const Icon = ICONS[t.variant];
        return (
          <div key={t.id} className={`toast toast--${t.variant}`}>
            <Icon className="toast__icon" size={16} strokeWidth={2} aria-hidden="true" />
            <span className="toast__message">{t.message}</span>
            <button
              type="button"
              className="toast__dismiss"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
