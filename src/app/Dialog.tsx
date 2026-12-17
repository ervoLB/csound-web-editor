import { useEffect, useId, useRef, type ReactNode } from 'react';

export interface DialogProps {
  title: string;
  children?: ReactNode;
  actions: ReactNode;
  onCancel: () => void;
}

/** Small accessible modal (role=dialog, Escape closes). */
export function Dialog({ title, children, actions, onCancel }: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancelRef.current();
      }
    };
    document.addEventListener('keydown', onKey, true);
    const previous = document.activeElement as HTMLElement | null;
    const focusable = panelRef.current?.querySelector<HTMLElement>('input, button, textarea, select');
    focusable?.focus();
    return () => {
      document.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="cswe-dialog-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="cswe-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panelRef}>
        <h2 id={titleId} className="cswe-dialog__title">
          {title}
        </h2>
        {children && <div className="cswe-dialog__body">{children}</div>}
        <div className="cswe-dialog__actions">{actions}</div>
      </div>
    </div>
  );
}
