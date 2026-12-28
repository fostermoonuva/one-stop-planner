import { useState } from "react";
import { CompassStarLogo } from "./CompassStarLogo";

type Mode = "signin" | "signup";

const authInputCls =
  "w-full rounded-xl px-4 py-3 text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/65 dark:placeholder:text-[#9AA5B1]/65 text-sm outline-none border border-[rgba(48,56,65,0.12)] dark:border-[rgba(239,232,221,0.10)] bg-[#EFE8DD]/70 dark:bg-[#1B222C] focus:bg-white dark:focus:bg-[#151B23] transition-all duration-200 focus:border-[#76ABAE] dark:focus:border-[#76ABAE] caret-[var(--accent-primary)]";

export function AuthScreen({
  onSignIn,
  onSignUp,
}: {
  onSignIn: (username: string, password: string) => Promise<void>;
  onSignUp: (username: string, password: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (mode === "signup" && password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") await onSignUp(username, password);
      else await onSignIn(username, password);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong";
      setError(
        msg.toLowerCase().includes("failed to fetch")
          ? "Cannot reach Supabase. Save .env with your project URL and API key, restart npm run dev, and check supabase.com that the project is active."
          : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 space-y-5 bg-[#F7F3EC] dark:bg-[#222B36] border border-[rgba(48,56,65,0.12)] dark:border-[rgba(239,232,221,0.10)]"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="mb-1 flex items-center justify-center">
            <CompassStarLogo size={52} />
          </div>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-xl tracking-tight">One Stop Planner</h1>
          <p className="text-[#5B6570] dark:text-[#9AA5B1]" style={{ fontSize: 13 }}>
            {mode === "signin" ? "Sign in to load your planner" : "Create an account to save your data"}
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[#5B6570] dark:text-[#9AA5B1]" style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Username
            </p>
            <input
              className={authInputCls}
              autoComplete="username"
              placeholder="e.g. foster"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void submit()}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[#5B6570] dark:text-[#9AA5B1]" style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Password
            </p>
            <input
              type="password"
              className={authInputCls}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void submit()}
            />
          </div>
          {mode === "signup" && (
            <div>
              <p className="mb-1.5 text-[#5B6570] dark:text-[#9AA5B1]" style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Confirm password
              </p>
              <input
                type="password"
                className={authInputCls}
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void submit()}
              />
            </div>
          )}
        </div>

        {error && (
          <p className="text-sm rounded-xl px-3 py-2 bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="w-full py-3.5 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 transition-all active:scale-[0.98]"
        >
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>

        <button
          type="button"
          className="w-full text-sm font-semibold text-[#76ABAE] hover:underline"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setError(null);
          }}
        >
          {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
