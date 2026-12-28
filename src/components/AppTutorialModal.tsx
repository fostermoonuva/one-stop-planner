import { useEffect, useState, type ElementType } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Command,
  Dumbbell,
  Heart,
  Plus,
  Sparkles,
  Target,
  Wallet,
} from "lucide-react";
import { CompassStarLogo, CompassStarOutlineIcon } from "./CompassStarLogo";

interface TutorialSlide {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  highlights: string[];
  accent: string;
  Icon?: ElementType;
  useLogo?: boolean;
}

const DESKTOP_SLIDES: TutorialSlide[] = [
  {
    id: "welcome",
    eyebrow: "Welcome",
    title: "Welcome to One Stop Planner",
    body: "Your schedule, workouts, health, goals, and budget live together in one calm workspace so every decision reflects your real day.",
    highlights: [
      "Unified Light (#EFE8DD) & Dark (#1B222C) editorial theme",
      "Real-time cross-domain connections across all 5 pillars",
      "Keyboard-first speed with automatic Supabase sync",
    ],
    accent: "#3B6FD8",
    useLogo: true,
  },
  {
    id: "command-center",
    eyebrow: "Home & Quick Capture",
    title: "Command Center & Cmd+K",
    body: "Start each day with your multi-column Daily Brief (Morning, Midday, Night), smart 2-hour workout window, and live budget & macro progress.",
    highlights: [
      "Press Cmd+K (or Ctrl+K) anywhere to log expenses, events, tasks, or foods",
      "Workout window adapts to your usual training time and skips past slots",
      "1-tap task checkoffs and habit toggles directly on Home",
    ],
    accent: "#76ABAE",
    Icon: Command,
  },
  {
    id: "calendar",
    eyebrow: "Schedule",
    title: "Calendar & Workload Pacing",
    body: "Navigate Day, Week, and Month views from the left sidebar with automatic Light, Moderate, and Busy workload ratings.",
    highlights: [
      "Unified layer filters: Events & Tasks, Goals, Workouts & Bills",
      "Built-in US holidays and external .ics calendar sync",
      "1-tap time-blocking fills untimed tasks into open gaps",
    ],
    accent: "#4D6D82",
    Icon: Calendar,
  },
  {
    id: "fitness-health",
    eyebrow: "Fitness & Health",
    title: "Workouts & Health Hub",
    body: "Track Lift, Cardio, Stretch, and Sport sessions with saved templates, alongside unified Nutrition, Sleep, Weight, and Hydration logs.",
    highlights: [
      "Background-safe rest timer pinned in the sticky workout header",
      "Quick Describe meal estimator & online food macro search",
      "Adaptive TDEE loop tailored to your 14-day weight trend",
    ],
    accent: "#5B8DEF",
    Icon: Heart,
  },
  {
    id: "goals-budget",
    eyebrow: "Habits & Finance",
    title: "Goals & Budget",
    body: "Build consistency with repeating habits and 30-day heatmaps while tracking Expected vs. Actual cash flow and Safe-to-Spend daily pacing.",
    highlights: [
      "Specific-day habits, flexible weekly targets, and milestones",
      "Separate Fixed Bills, Discretionary, Tax Withholding & Investments",
      "Recurring bills, credit card due dates & deficit rollover toggle",
    ],
    accent: "#D99B43",
    Icon: Wallet,
  },
  {
    id: "insights",
    eyebrow: "Analytics",
    title: "Deep Insights & AI Coach",
    body: "Switch to Insights anytime to explore Weekly and Monthly reviews, cross-domain patterns, and your privacy-safe AI Coach.",
    highlights: [
      "See how busy days impact workouts, sleep, and spending",
      "Weekly slash-date summaries (e.g., 12/12-12/18)",
      "Replay this tour anytime from Settings → Data, Sync & Account",
    ],
    accent: "#7B6D8D",
    Icon: CompassStarOutlineIcon,
  },
];

const MOBILE_SLIDES: TutorialSlide[] = [
  {
    id: "m-welcome",
    eyebrow: "Welcome",
    title: "Welcome to One Stop Planner",
    body: "Designed for fast, thumb-friendly daily logging on the go — keeping your day, health, workouts, and budget in sync.",
    highlights: [
      "Logging-first Home with zero clutter",
      "Bottom thumb bar for your 4 core hubs + Quick-Log",
      "Use More ▾ in the top bar for Fitness, Goals, Insights & Settings",
    ],
    accent: "#3B6FD8",
    useLogo: true,
  },
  {
    id: "m-quick-log",
    eyebrow: "Thumb Zone",
    title: "1-Tap Logging with +",
    body: "Tap the orange + button in the bottom bar anytime to open your Quick-Log sheet or type naturally to log in seconds.",
    highlights: [
      "Smart capture: type \"Chipotle $14 food\" or \"Dentist Fri 2pm\"",
      "2×3 large tap grid for Meals, Barcodes, Expenses & Workouts",
      "Quick +1 Cup of Water button right on Home and in the sheet",
    ],
    accent: "#5B8DEF",
    Icon: Plus,
  },
  {
    id: "m-workouts",
    eyebrow: "Active Training",
    title: "Fast Active Workouts",
    body: "Start a live workout or load a saved template in one tap. Your elapsed time and rest timer stay pinned at the top while you scroll.",
    highlights: [
      "Timestamp-based rest timer keeps running if you swipe out",
      "Alert chime, vibration & notification when rest finishes",
      "Quick +30s and Skip buttons right in the sticky header",
    ],
    accent: "#3B6FD8",
    Icon: Dumbbell,
  },
  {
    id: "m-calendar-habits",
    eyebrow: "Daily Flow",
    title: "Calendar & Daily Habits",
    body: "Check off tasks and habits straight from Home with generous tap targets, or jump into Day, Week, and Month views from the bottom bar.",
    highlights: [
      "44px+ touch targets for effortless one-handed checkoffs",
      "Goals, Workouts & Credit Card due dates show right on Calendar",
      "Swipe-friendly bottom-sheet modals above the iPhone home bar",
    ],
    accent: "#76ABAE",
    Icon: Target,
  },
  {
    id: "m-insights",
    eyebrow: "On-Demand",
    title: "Insights When You Want Them",
    body: "Home stays focused on action today. Expand Brief & Insights whenever you want your 2-hour workout window or trends.",
    highlights: [
      "Tap the collapsible Brief & Insights card right on Home",
      "Full Weekly/Monthly reviews and AI Coach under More ▾ → Insights",
      "Replay this tour anytime from Settings",
    ],
    accent: "#7B6D8D",
    Icon: Sparkles,
  },
];

export interface AppTutorialModalProps {
  onClose: () => void;
  onComplete: () => void;
}

export function AppTutorialModal({ onClose, onComplete }: AppTutorialModalProps) {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const slides = isMobile ? MOBILE_SLIDES : DESKTOP_SLIDES;
  const safeIndex = Math.min(stepIndex, slides.length - 1);
  const slide = slides[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === slides.length - 1;

  const finish = () => {
    onComplete();
    onClose();
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        finish();
      } else if (e.key === "ArrowRight" && !isLast) {
        setStepIndex(i => Math.min(slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft" && !isFirst) {
        setStepIndex(i => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const modal = (
    <div
      className={`fixed inset-0 z-[125] flex bg-black/55 dark:bg-black/65 backdrop-blur-sm ${
        isMobile ? "items-end justify-center p-0" : "items-center justify-center p-6"
      }`}
      onClick={finish}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="One Stop Planner Tutorial"
        onClick={e => e.stopPropagation()}
        className={`w-full bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] shadow-2xl overflow-hidden flex flex-col ${
          isMobile
            ? "rounded-t-3xl max-h-[88dvh] animate-sheet-up pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "max-w-lg rounded-2xl max-h-[85vh] animate-modal-pop"
        }`}
      >
        {isMobile && (
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-4 pb-3 border-b border-[var(--divider)]">
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: slide.accent }}
            />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
              {isMobile ? "Mobile Tour" : "Web Tour"} · {safeIndex + 1} of {slides.length}
            </span>
          </div>
          <button
            type="button"
            onClick={finish}
            className="min-h-[36px] px-3 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            {isLast ? "Done" : "Skip"}
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-6 overflow-y-auto flex-1 space-y-5">
          <div className="flex items-start gap-4">
            {slide.useLogo ? (
              <div className="w-14 h-14 rounded-2xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex items-center justify-center flex-shrink-0">
                <CompassStarLogo size={38} />
              </div>
            ) : slide.Icon ? (
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 border"
                style={{
                  backgroundColor: `${slide.accent}1A`,
                  borderColor: `${slide.accent}35`,
                  color: slide.accent,
                }}
              >
                <slide.Icon size={26} strokeWidth={1.9} />
              </div>
            ) : null}

            <div className="min-w-0 flex-1">
              <p
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: slide.accent }}
              >
                {slide.eyebrow}
              </p>
              <h2 className="text-xl font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD] mt-0.5 leading-snug">
                {slide.title}
              </h2>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#5B6570] dark:text-[#9AA5B1]">
            {slide.body}
          </p>

          <ul className="space-y-2.5 pt-1">
            {slide.highlights.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-xs font-medium text-[#303841] dark:text-[#EFE8DD] leading-relaxed"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0"
                  style={{ backgroundColor: slide.accent }}
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 border-t border-[var(--divider)] flex items-center justify-between gap-3">
          {/* Progress Dots */}
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  idx === safeIndex ? "w-5" : "w-1.5 bg-[#303841]/20 dark:bg-[#EFE8DD]/20"
                }`}
                style={idx === safeIndex ? { backgroundColor: slide.accent } : undefined}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex(i => Math.max(0, i - 1))}
                className="min-h-[42px] px-4 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] inline-flex items-center gap-1.5 active:scale-95 transition-transform"
              >
                <ArrowLeft size={13} />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  finish();
                } else {
                  setStepIndex(i => Math.min(slides.length - 1, i + 1));
                }
              }}
              className="min-h-[42px] px-5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white inline-flex items-center gap-1.5 active:scale-95 transition-all"
            >
              {isLast ? "Get Started" : "Next"}
              {!isLast && <ArrowRight size={13} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : null;
}
