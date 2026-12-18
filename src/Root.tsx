import { useState, useEffect } from "react";
import App from "./app/App";
import { AuthScreen } from "./components/AuthScreen";
import { CompassStarIntro } from "./components/CompassStarIntro";
import { useAuth } from "./hooks/useAuth";

function LoadingScreen() {
  return (
    <div
      className="min-h-screen flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      <div className="text-center">
        <div className="w-12 h-12 rounded-full border-2 border-[#303841]/15 dark:border-[#EFE8DD]/15 border-t-[#76ABAE] animate-spin mx-auto mb-4" />
        <p className="text-[#5B6570] dark:text-[#9AA5B1] text-sm font-medium">Loading…</p>
      </div>
    </div>
  );
}

function SetupRequired() {
  return (
    <div
      className="min-h-screen flex items-center justify-center px-6 bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      <div className="max-w-md">
        <div className="rounded-2xl p-6 bg-[#F7F3EC] dark:bg-[#222B36] border border-[rgba(48,56,65,0.12)] dark:border-[rgba(239,232,221,0.10)]">
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-lg mb-3">Supabase not configured</h1>
          <p className="text-[#5B6570] dark:text-[#9AA5B1] text-sm leading-relaxed">
            Copy <code className="px-1.5 py-0.5 rounded bg-[#E5DDD0] dark:bg-[#151B23] text-[#303841] dark:text-[#EFE8DD] font-mono text-xs">.env.example</code> to <code className="px-1.5 py-0.5 rounded bg-[#E5DDD0] dark:bg-[#151B23] text-[#303841] dark:text-[#EFE8DD] font-mono text-xs">.env</code>,
            add your project URL and anon key, run the SQL in <code className="px-1.5 py-0.5 rounded bg-[#E5DDD0] dark:bg-[#151B23] text-[#303841] dark:text-[#EFE8DD] font-mono text-xs">supabase/schema.sql</code>,
            then restart <code className="px-1.5 py-0.5 rounded bg-[#E5DDD0] dark:bg-[#151B23] text-[#303841] dark:text-[#EFE8DD] font-mono text-xs">npm run dev</code>.
          </p>
        </div>
      </div>
    </div>
  );
}

export function Root() {
  const { configured, session, userId, username, loading, signIn, signUp, signOut } = useAuth();
  const [launchDone, setLaunchDone] = useState(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem("osp_launch_seen") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem("darkMode");
      if (saved && JSON.parse(saved) === true) {
        document.documentElement.classList.add("dark");
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  if (!configured) return <SetupRequired />;
  if (loading) return <LoadingScreen />;
  if (!session || !userId || !username) {
    return (
      <>
        <AuthScreen onSignIn={signIn} onSignUp={signUp} />
        {!launchDone && <CompassStarIntro onComplete={() => setLaunchDone(true)} />}
      </>
    );
  }

  return <App userId={userId} username={username} onSignOut={signOut} />;
}
