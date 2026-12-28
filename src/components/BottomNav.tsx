import { useEffect, useRef, useState, type ElementType } from "react";
import { Heart, Calendar, ChevronDown, Dumbbell, Home, Plus, Settings, Target, Wallet } from "lucide-react";
import { CompassStarOutlineIcon } from "./CompassStarLogo";

export type BottomNavScreen = "home" | "fitness" | "nutrition" | "calendar" | "goals" | "budget" | "insights" | "settings";

interface BottomNavProps {
  screen: BottomNavScreen;
  onChange: (screen: BottomNavScreen) => void;
  onAccountClick: () => void;
  onAddClick: () => void;
  username: string;
  hasInsightsDot?: boolean;
}

export function BottomNav({ screen, onChange, onAccountClick, onAddClick, username, hasInsightsDot = false }: BottomNavProps) {
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const items: { id: BottomNavScreen; icon: ElementType; label: string }[] = [
    { id: "home", icon: Home, label: "Home" },
    { id: "calendar", icon: Calendar, label: "Calendar" },
    { id: "fitness", icon: Dumbbell, label: "Fitness" },
    { id: "nutrition", icon: Heart, label: "Health" },
    { id: "goals", icon: Target, label: "Goals" },
    { id: "budget", icon: Wallet, label: "Budget" },
    { id: "insights", icon: CompassStarOutlineIcon, label: "Insights" },
  ];
  const current =
    screen === "settings"
      ? { id: "settings" as BottomNavScreen, icon: Settings, label: "Settings" }
      : items.find(item => item.id === screen) ?? items[0];
  const initials = username.slice(0, 2).toUpperCase();

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setPageMenuOpen(false);
    };
    if (pageMenuOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [pageMenuOpen]);

  return (
    <div className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-auto max-w-md px-4">
      <div className="relative flex items-center justify-between gap-4 px-4 py-2.5 rounded-full bg-[#F7F3EC]/85 dark:bg-[#222B36]/85 backdrop-blur-xl border border-[var(--divider)] shadow-xl">
        <button onClick={() => { setPageMenuOpen(false); onAccountClick(); }} className={`w-10 h-10 rounded-full flex items-center justify-center border transition-all duration-200 active:scale-[0.97] ${screen === "settings" ? "bg-[#76ABAE]/22 border-[#76ABAE] text-[#76ABAE] ring-2 ring-[#76ABAE]/35" : "bg-[#E5DDD0] dark:bg-[#151B23] text-[#76ABAE] border-[var(--divider)]"}`} style={{ fontSize: 11, fontWeight: 700 }}>{initials}</button>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setPageMenuOpen(!pageMenuOpen)} className="flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] transition-all duration-200 active:scale-[0.97]">
            <current.icon size={16} strokeWidth={1.8} className="text-[#76ABAE]" />
            <span className="text-xs font-semibold">{current.label}</span>
            {hasInsightsDot && screen !== "insights" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
            )}
            <ChevronDown size={12} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
          {pageMenuOpen && (
            <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-40 flex flex-col gap-1 p-2 rounded-2xl bg-[#F7F3EC]/95 dark:bg-[#222B36]/95 backdrop-blur-xl border border-[var(--divider)] shadow-xl animate-modal-pop">
              {items.map(item => {
                const active = screen === item.id;
                return (
                  <button key={item.id} onClick={() => { onChange(item.id); setPageMenuOpen(false); }} className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-left transition-all duration-150 active:scale-[0.97] ${active ? "bg-[#76ABAE]/18" : "hover:bg-black/5 dark:hover:bg-white/5"}`}>
                    <item.icon size={16} strokeWidth={1.8} className={active ? "text-[#76ABAE]" : "text-[#5B6570] dark:text-[#9AA5B1]"} />
                    <span className={`flex-1 text-xs font-semibold ${active ? "text-[#76ABAE]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>{item.label}</span>
                    {item.id === "insights" && hasInsightsDot && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button onClick={() => { setPageMenuOpen(false); onAddClick(); }} className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white transition-all duration-200 active:scale-[0.97]">
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}
