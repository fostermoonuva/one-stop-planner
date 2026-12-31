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
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const scrollY = window.scrollY;

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    if (overlayRef.current) overlayRef.current.scrollTop = 0;

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={overlayRef}
      onClick={onClose}
      className={`fixed inset-0 ${zIndexClass} flex items-end md:items-start justify-center overflow-y-auto overscroll-contain bg-black/50 dark:bg-black/60 backdrop-blur-sm p-0 sm:p-0 md:p-6 pt-8 md:pt-14`}
      style={{ WebkitOverflowScrolling: "touch" }}
    >
      {children}
    </div>,
    document.body
  );
}
