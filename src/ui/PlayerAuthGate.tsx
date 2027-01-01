import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "../engine/leaderboard";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { Btn, Panel } from "./common";

type GatePhase = "checking" | "unauthenticated" | "offline" | "authenticated";
type AuthTab = "login" | "register";

const USERNAME_RE = /^[a-zA-Z0-9 _-]+$/;

function isCoarsePointer(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function blurAndSettle(cb: () => void) {
  (document.activeElement as HTMLElement | null)?.blur?.();
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      cb();
    };
    window.requestAnimationFrame(run);
    setTimeout(run, 80);
  } else {
    setTimeout(cb, 80);
  }
}

export function PlayerAuthGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<GatePhase>("checking");
  const [tab, setTab] = useState<AuthTab>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [allowAutoFocus] = useState(() => !isCoarsePointer());

  useEffect(() => {
    let alive = true;
    authClient
      .restoreSession()
      .then((res) => {
        if (!alive) return;
        if (res.state === "authenticated") {
          setPhase("authenticated");
          return;
        }
        if (res.state === "offline") {
          setPhase("offline");
          setNotice(res.message ?? "Leaderboard server is unreachable.");
          return;
        }
        setPhase("unauthenticated");
        if (res.message) setNotice(res.message);
      })
      .catch(() => {
        if (!alive) return;
        setPhase("offline");
        setNotice("Leaderboard server is unreachable.");
      });
    return () => {
      alive = false;
    };
  }, []);

  if (phase === "authenticated") return <>{children}</>;

  if (phase === "checking") {
    return (
      <main className="h-[100dvh] w-full overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 text-white safe-top safe-bottom safe-x">
        <div className="flex min-h-full items-center justify-center p-4">
          <Panel noBlur className="w-full max-w-sm p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-2 border-white/15 border-t-pink-400" />
            <div className="text-sm font-semibold text-slate-200">Restoring account…</div>
            <div className="mt-1 text-xs text-slate-400">Syncing your profile &amp; cloud save</div>
          </Panel>
        </div>
      </main>
    );
  }

  const switchTab = (next: AuthTab) => {
    if (busy) return;
    setTab(next);
    setError("");
    setNotice("");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleanUser = username.replace(/\s+/g, " ").trim();
    if (cleanUser.length < 2 || cleanUser.length > 20 || !USERNAME_RE.test(cleanUser)) {
      setError("Username must be 2–20 chars (letters, numbers, space, _, -).");
      return;
    }
    if (tab === "register") {
      if (password.length < 6 || password.length > 128) {
        setError("Password must be 6–128 characters.");
        return;
      }
      if (password !== confirm) {
        setError("Passwords do not match.");
        return;
      }
    } else if (!password) {
      setError("Please enter your password.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res =
        tab === "register"
          ? await authClient.register(cleanUser, password, useUI.getState().settings.livery)
          : await authClient.login(cleanUser, password);
      if (res.ok) {
        setPassword("");
        setConfirm("");
        blurAndSettle(() => setPhase("authenticated"));
        return;
      }
      if (res.offline) setPhase("offline");
      setError(res.error ?? (tab === "register" ? "Could not create account." : "Invalid username or password."));
    } finally {
      setBusy(false);
    }
  };

  const playOffline = () => {
    authClient.enterOfflineGuest();
    blurAndSettle(() => setPhase("authenticated"));
  };

  return (
    <main className="h-[100dvh] w-full overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 text-white safe-top safe-bottom safe-x">
      <div className="flex min-h-full items-center justify-center p-4">
        <Panel noBlur className="w-full max-w-sm p-6 text-center shadow-2xl">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/15 text-2xl ring-1 ring-pink-400/30">
            🤖
          </div>
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pink-400">
            Operator Account
          </div>
          <h1 className="mt-1 text-3xl font-black tracking-tight">
            COCO<span className="text-pink-500"> CITY</span>
          </h1>
          <p className="mt-1.5 text-xs text-slate-400">
            Sign in to sync your cloud save &amp; rank on Table Toppers.
          </p>

          {/* Two crisp tabs: Existing User / New User */}
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-950/90 p-1 ring-1 ring-white/10">
            <button
              type="button"
              onClick={() => switchTab("login")}
              className={cn(
                "rounded-lg px-2 py-2 text-xs font-bold transition",
                tab === "login"
                  ? "bg-pink-500 text-white shadow-md shadow-pink-500/25"
                  : "text-slate-300 hover:bg-white/8 hover:text-white",
              )}
            >
              Existing User
            </button>
            <button
              type="button"
              onClick={() => switchTab("register")}
              className={cn(
                "rounded-lg px-2 py-2 text-xs font-bold transition",
                tab === "register"
                  ? "bg-pink-500 text-white shadow-md shadow-pink-500/25"
                  : "text-slate-300 hover:bg-white/8 hover:text-white",
              )}
            >
              New User
            </button>
          </div>

          <form
            key={tab}
            onSubmit={onSubmit}
            autoComplete="off"
            className="mt-4 flex flex-col gap-3 text-left"
          >
            <div>
              <input
                type="text"
                name={tab === "register" ? "new-operator-id" : "operator-id"}
                value={username}
                maxLength={20}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Username (2–20 chars)"
                autoFocus={allowAutoFocus}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                disabled={busy}
                className="w-full rounded-xl bg-slate-950/90 px-3.5 py-3 text-sm text-white placeholder-slate-500 outline-none ring-1 ring-white/15 focus:ring-pink-400 disabled:opacity-50"
              />
            </div>

            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                name={tab === "register" ? "new-operator-pass" : "operator-pass"}
                value={password}
                maxLength={128}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                placeholder={tab === "register" ? "Password (6+ chars)" : "Password"}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                disabled={busy}
                className="w-full rounded-xl bg-slate-950/90 px-3.5 py-3 pr-14 text-sm text-white placeholder-slate-500 outline-none ring-1 ring-white/15 focus:ring-pink-400 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-white/10 hover:text-white"
              >
                {showPass ? "Hide" : "Show"}
              </button>
            </div>

            {tab === "register" && (
              <input
                type={showPass ? "text" : "password"}
                name="confirm-operator-pass"
                value={confirm}
                maxLength={128}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Confirm password"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                disabled={busy}
                className="w-full rounded-xl bg-slate-950/90 px-3.5 py-3 text-sm text-white placeholder-slate-500 outline-none ring-1 ring-white/15 focus:ring-pink-400 disabled:opacity-50"
              />
            )}

            {notice && !error && (
              <div className="rounded-lg bg-amber-500/12 px-3 py-2 text-center text-xs text-amber-200 ring-1 ring-amber-400/30">
                {notice}
              </div>
            )}

            {error && (
              <div className="rounded-lg bg-red-500/15 px-3 py-2 text-center text-xs font-semibold text-red-300 ring-1 ring-red-400/30">
                {error}
              </div>
            )}

            <Btn
              type="submit"
              tone="primary"
              disabled={busy}
              className="mt-1 w-full py-3 text-base"
            >
              {busy
                ? tab === "register"
                  ? "Creating account…"
                  : "Signing in…"
                : tab === "register"
                  ? "Create Account & Play"
                  : "Log In & Play"}
            </Btn>
          </form>

          {/* Only shown when the API is unset or unreachable */}
          {phase === "offline" && (
            <div className="mt-3 border-t border-white/10 pt-3">
              <Btn className="w-full text-xs" onClick={playOffline}>
                Play Offline (Unranked)
              </Btn>
              <div className="mt-1.5 text-[10px] text-slate-500">
                API unavailable — progress saves locally on this device only.
              </div>
            </div>
          )}
        </Panel>
      </div>
    </main>
  );
}
