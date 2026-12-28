import { useState, useEffect, useRef, useCallback } from "react";

export interface SplashIntroProps {
  onComplete: () => void;
}

const TITLE_TEXT = "One Stop Planner";
const SESSION_KEY = "osp_intro_seen";

export function SplashIntro({ onComplete }: SplashIntroProps) {
  const [charCount, setCharCount] = useState(0);
  const [exiting, setExiting] = useState(false);
  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem(SESSION_KEY, "true");
    } catch {
      // Ignore storage failures in restricted contexts
    }
    onComplete();
  }, [onComplete]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(id => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const handleSkip = useCallback(() => {
    if (completedRef.current) return;
    clearTimers();
    try {
      sessionStorage.setItem(SESSION_KEY, "true");
    } catch {
      // Ignore storage failures
    }
    setCharCount(TITLE_TEXT.length);
    setExiting(true);
    const t = window.setTimeout(finishIntro, 180);
    timersRef.current.push(t);
  }, [clearTimers, finishIntro]);

  useEffect(() => {
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(SESSION_KEY) === "true";
    } catch {
      alreadySeen = false;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (alreadySeen || prefersReducedMotion) {
      finishIntro();
      return;
    }

    let idx = 0;
    const typeNext = () => {
      idx += 1;
      setCharCount(idx);
      if (idx < TITLE_TEXT.length) {
        const t = window.setTimeout(typeNext, 55);
        timersRef.current.push(t);
      } else {
        // Pause briefly once full title is typed, then fade & slide upward
        const pauseTimer = window.setTimeout(() => {
          setExiting(true);
          const exitTimer = window.setTimeout(() => {
            finishIntro();
          }, 450);
          timersRef.current.push(exitTimer);
        }, 350);
        timersRef.current.push(pauseTimer);
      }
    };

    const startTimer = window.setTimeout(typeNext, 90);
    timersRef.current.push(startTimer);

    return clearTimers;
  }, [clearTimers, finishIntro]);

  return (
    <div
      role="dialog"
      aria-label="Opening One Stop Planner"
      onClick={handleSkip}
      className={[
        "fixed inset-0 z-50 flex flex-col items-center justify-center px-6 cursor-pointer select-none",
        "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]",
        "transition-all duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
        exiting ? "opacity-0 -translate-y-6 pointer-events-none" : "opacity-100 translate-y-0",
      ].join(" ")}
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      <div className="text-center">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight">
          <span>{TITLE_TEXT.slice(0, charCount)}</span>
          <span
            aria-hidden="true"
            className="inline-block w-[3px] h-[0.92em] ml-1.5 align-middle rounded-full bg-[var(--accent-primary)] animate-blink-cursor"
          />
        </h1>
        <p className="mt-4 text-xs font-medium tracking-wider uppercase text-[#5B6570] dark:text-[#9AA5B1] opacity-70">
          Tap anywhere to continue
        </p>
      </div>
    </div>
  );
}
