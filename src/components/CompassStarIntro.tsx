import { useState, useEffect, useRef, useCallback } from "react";
import { Calendar, Dumbbell, Heart, Target, Wallet } from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";

export interface CompassStarIntroProps {
  onComplete: () => void;
}

type IntroPhase = "init" | "line" | "circle" | "morph" | "title" | "exit";

const LAUNCH_SEEN_KEY = "osp_launch_seen";
const BRAND_TITLE = "One Stop Planner";

interface PillarIcon {
  id: string;
  Icon: React.ElementType;
  angleDeg: number;
  colorClass: string;
}

const PILLARS: PillarIcon[] = [
  { id: "calendar",  Icon: Calendar, angleDeg: -90, colorClass: "text-[var(--accent-tint-fg)]" },
  { id: "fitness",   Icon: Dumbbell, angleDeg: -18, colorClass: "text-[#76ABAE]" },
  { id: "nutrition", Icon: Heart,    angleDeg: 54,  colorClass: "text-[#303841] dark:text-[#4D6D82]" },
  { id: "goals",     Icon: Target,   angleDeg: 126, colorClass: "text-[#D99B43]" },
  { id: "budget",    Icon: Wallet,   angleDeg: 198, colorClass: "text-[#7B6D8D]" },
];

export function CompassStarIntro({ onComplete }: CompassStarIntroProps) {
  const [phase, setPhase] = useState<IntroPhase>("init");
  const [showLogo, setShowLogo] = useState(false);
  const [pulseLogo, setPulseLogo] = useState(false);
  const [charCount, setCharCount] = useState(0);
  const [showSubtitle, setShowSubtitle] = useState(false);

  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(id => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const markComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem(LAUNCH_SEEN_KEY, "true");
    } catch {
      // Ignore storage failures
    }
    onComplete();
  }, [onComplete]);

  const handleSkip = useCallback(() => {
    if (completedRef.current) return;
    clearTimers();
    try {
      sessionStorage.setItem(LAUNCH_SEEN_KEY, "true");
    } catch {
      // Ignore storage failures
    }
    setShowLogo(true);
    setCharCount(BRAND_TITLE.length);
    setShowSubtitle(true);
    setPhase("exit");
    const t = window.setTimeout(markComplete, 220);
    timersRef.current.push(t);
  }, [clearTimers, markComplete]);

  useEffect(() => {
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(LAUNCH_SEEN_KEY) === "true";
    } catch {
      alreadySeen = false;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (alreadySeen) {
      markComplete();
      return;
    }

    if (prefersReducedMotion) {
      setShowLogo(true);
      setCharCount(BRAND_TITLE.length);
      setShowSubtitle(true);
      setPhase("title");
      const t1 = window.setTimeout(() => setPhase("exit"), 450);
      const t2 = window.setTimeout(markComplete, 650);
      timersRef.current.push(t1, t2);
      return clearTimers;
    }

    const push = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    // Phase 1 (0ms – 1150ms): Raw icons slide in from left in a horizontal line
    push(() => setPhase("line"), 30);

    // Phase 2 (1150ms – 2150ms): Lift and arrange into 5 circular star-point positions
    push(() => setPhase("circle"), 1150);

    // Phase 3 (2150ms – 3150ms): Raw icons scale down & fade as Compass Star rays expand & lock
    push(() => {
      setPhase("morph");
      setShowLogo(true);
    }, 2150);

    push(() => setPulseLogo(true), 2950);

    // Phase 4 (3150ms – 4400ms + 450ms hold): Typewriter title & tracked subtitle
    push(() => {
      setPhase("title");
      let idx = 0;
      const typeNext = () => {
        idx += 1;
        setCharCount(idx);
        if (idx < BRAND_TITLE.length) {
          push(typeNext, 65);
        } else {
          setShowSubtitle(true);
        }
      };
      typeNext();
    }, 3150);

    // Phase 5 (4850ms – 5400ms): Fade & lift into Sign-In
    push(() => setPhase("exit"), 4850);
    push(markComplete, 5400);

    return clearTimers;
  }, [clearTimers, markComplete]);

  return (
    <div
      role="dialog"
      aria-label="Launching One Stop Planner"
      onClick={handleSkip}
      className={[
        "fixed inset-0 z-50 flex flex-col items-center justify-center px-6 cursor-pointer select-none overflow-hidden",
        "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]",
        "transition-all duration-[550ms] ease-out",
        phase === "exit" ? "opacity-0 -translate-y-5 pointer-events-none" : "opacity-100 translate-y-0",
      ].join(" ")}
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      {/* ── Central Animation Stage ── */}
      <div className="relative flex items-center justify-center w-56 h-56">
        {/* 5 Standalone Raw Pillar Icons (Line -> Circle -> Morph fade-out) */}
        {PILLARS.map((p, idx) => {
          const lineX = (idx - 2) * 58;
          const lineY = 14;
          const rad = (p.angleDeg * Math.PI) / 180;
          const circleX = Math.cos(rad) * 68;
          const circleY = Math.sin(rad) * 68;

          let transform = `translate(calc(-120vw + ${lineX}px), ${lineY}px) scale(1)`;
          let opacity = 0;
          let transitionDelay = `${idx * 110}ms`;
          let transitionDuration = "750ms";

          if (phase === "line") {
            transform = `translate(${lineX}px, ${lineY}px) scale(1)`;
            opacity = 1;
            transitionDelay = `${idx * 110}ms`;
            transitionDuration = "750ms";
          } else if (phase === "circle") {
            transform = `translate(${circleX.toFixed(1)}px, ${circleY.toFixed(1)}px) scale(1)`;
            opacity = 1;
            transitionDelay = "0ms";
            transitionDuration = "900ms";
          } else if (phase === "morph" || phase === "title" || phase === "exit") {
            transform = `translate(${(circleX * 0.42).toFixed(1)}px, ${(circleY * 0.42).toFixed(1)}px) scale(0.35)`;
            opacity = 0;
            transitionDelay = "0ms";
            transitionDuration = "900ms";
          }

          return (
            <div
              key={p.id}
              aria-hidden="true"
              className="absolute flex items-center justify-center"
              style={{
                transform,
                opacity,
                transitionProperty: "transform, opacity",
                transitionDuration,
                transitionDelay,
                transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <p.Icon size={44} strokeWidth={2} className={p.colorClass} />
            </div>
          );
        })}

        {/* Refined 5-Point Compass Star SVG morphing in */}
        {showLogo && (
          <div className={`relative z-10 ${pulseLogo ? "animate-compass-pulse" : ""}`}>
            <CompassStarLogo size={104} animateRays />
          </div>
        )}
      </div>

      {/* ── Typewriter Brand Title ── */}
      <div className="mt-3 text-center min-h-[4.5rem]">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD] min-h-[1.25em]">
          <span>{BRAND_TITLE.slice(0, charCount)}</span>
          {(phase === "title" || phase === "exit") && charCount > 0 && (
            <span
              aria-hidden="true"
              className="inline-block w-[2.5px] h-[0.9em] ml-1 align-middle rounded-full bg-[var(--accent-primary)] animate-blink-cursor"
            />
          )}
        </h1>

        <p
          className={[
            "mt-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#5B6570] dark:text-[#9AA5B1]",
            "transition-all duration-500 ease-out",
            showSubtitle ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1",
          ].join(" ")}
        >
          Your Day, Unified
        </p>
      </div>

      <p className="mt-8 text-[11px] font-medium tracking-wider uppercase text-[#5B6570]/60 dark:text-[#9AA5B1]/60">
        Tap anywhere to continue
      </p>
    </div>
  );
}
