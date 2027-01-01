import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Btn, Panel } from "./common";

const SALT = "coco-city-v1:";
const PASS_HASH = "bec45b43e3f0c4516d35650792a88a991d988a10807d342b17d2088aff7fa424";
const STORE_KEY = "cococity.access.v1";
const MAX_ATTEMPTS = 5;
const COOLDOWN_SEC = 5;

function isCoarsePointer(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function readSavedUnlock(): boolean {
  try {
    return (
      sessionStorage.getItem(STORE_KEY) === PASS_HASH ||
      localStorage.getItem(STORE_KEY) === PASS_HASH
    );
  } catch {
    return false;
  }
}

function saveUnlock(remember: boolean) {
  try {
    sessionStorage.setItem(STORE_KEY, PASS_HASH);
    if (remember) localStorage.setItem(STORE_KEY, PASS_HASH);
  } catch {
    // storage unavailable (private mode, etc.)
  }
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function PasswordGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(readSavedUnlock);
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [allowAutoFocus] = useState(() => !isCoarsePointer());

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (unlocked) return <>{children}</>;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (checking || cooldown > 0) return;
    const entered = value.trim();
    if (!entered) {
      setError("Please enter the password.");
      return;
    }
    setChecking(true);
    setError("");
    try {
      const hash = await sha256Hex(SALT + entered);
      if (safeEqual(hash, PASS_HASH)) {
        saveUnlock(remember);
        (document.activeElement as HTMLElement | null)?.blur?.();
        setUnlocked(true);
        return;
      }
      const next = attempts + 1;
      setValue("");
      if (next >= MAX_ATTEMPTS) {
        setAttempts(0);
        setCooldown(COOLDOWN_SEC);
        setError(`Too many tries. Wait ${COOLDOWN_SEC}s.`);
      } else {
        setAttempts(next);
        setError("Wrong password. Try again.");
      }
    } catch {
      setError("Secure hashing is unavailable in this browser.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="h-[100dvh] w-full overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 text-white safe-top safe-bottom safe-x">
      <div className="flex min-h-full items-center justify-center p-4">
        <Panel noBlur className="w-full max-w-sm p-6 text-center shadow-2xl">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/15 text-2xl ring-1 ring-pink-400/30">
            🔒
          </div>
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pink-400">
            Private Access
          </div>
          <h1 className="mt-1 text-3xl font-black tracking-tight">
            COCO<span className="text-pink-500"> CITY</span>
          </h1>
          <p className="mt-1.5 text-xs text-slate-400">
            Enter the access password to launch the simulator.
          </p>

          <form onSubmit={onSubmit} autoComplete="off" className="mt-5 flex flex-col gap-3 text-left">
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                name="site-access-code"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Enter password"
                autoFocus={allowAutoFocus}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                disabled={cooldown > 0 || checking}
                className="w-full rounded-xl bg-slate-950/90 px-3.5 py-3 pr-14 text-sm text-white placeholder-slate-500 outline-none ring-1 ring-white/15 focus:ring-pink-400 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-white/10 hover:text-white"
              >
                {show ? "Hide" : "Show"}
              </button>
            </div>

            <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 accent-pink-500"
              />
              Remember this device
            </label>

            {error && (
              <div className="rounded-lg bg-red-500/15 px-3 py-2 text-center text-xs font-semibold text-red-300 ring-1 ring-red-400/30">
                {cooldown > 0 ? `Too many tries. Wait ${cooldown}s.` : error}
              </div>
            )}

            <Btn
              type="submit"
              tone="primary"
              disabled={cooldown > 0 || checking}
              className="mt-1 w-full py-3 text-base"
            >
              {cooldown > 0 ? `Wait ${cooldown}s` : checking ? "Checking..." : "Unlock & Play"}
            </Btn>
          </form>
        </Panel>
      </div>
    </main>
  );
}
