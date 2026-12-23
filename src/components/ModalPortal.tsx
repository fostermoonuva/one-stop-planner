import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ModalPortalProps {
  children: ReactNode;
  onClose?: () => void;
  zIndexClass?: string;
}

/**
 * Viewport-pinned portal modal wrapper.
 * Mounts directly onto `document.body` so parent scroll containers or CSS transforms
 * can never push a modal off-screen. Locks background body scroll while open.
 */
export function ModalPortal({
  children,
  onClose,
  zIndexClass = "z-[100]",
}: ModalPortalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (overlayRef.current) overlayRef.current.scrollTop = 0;

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={overlayRef}
      onClick={onClose}
      className={`fixed inset-0 ${zIndexClass} flex items-end md:items-start justify-center overflow-y-auto bg-black/50 dark:bg-black/60 backdrop-blur-sm p-0 sm:p-0 md:p-6 pt-8 md:pt-14`}
    >
      {children}
    </div>,
    document.body
  );
}
