import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../utils/cn";

export function Btn({ className, tone = "ghost", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "ghost" | "danger" | "active" }) {
  return (
    <button
      {...p}
      onPointerUp={(e) => e.currentTarget.blur()}
      className={cn(
        "select-none rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 [@media(pointer:coarse)]:min-h-[42px]",
        tone === "primary" && "bg-pink-500 text-white shadow-lg shadow-pink-500/25 hover:bg-pink-400",
        tone === "ghost" && "bg-white/8 text-slate-100 ring-1 ring-white/12 hover:bg-white/16",
        tone === "active" && "bg-cyan-400 text-slate-950",
        tone === "danger" && "bg-red-500/20 text-red-200 ring-1 ring-red-400/40 hover:bg-red-500/30",
        className,
      )}
    />
  );
}

export const Panel = ({ children, className, noBlur = false }: { children: ReactNode; className?: string; noBlur?: boolean }) => (
  <div
    className={cn(
      "rounded-2xl p-4 text-slate-100 ring-1 ring-white/10",
      noBlur ? "bg-slate-900/95" : "bg-slate-950/78 backdrop-blur-md",
      className,
    )}
  >
    {children}
  </div>
);

export const Label = ({ children }: { children: ReactNode }) => <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{children}</div>;

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const keyName = (code: string) => code.replace(/^Key|^Digit/, "").replace("Space", "Space").replace("Escape", "Esc");
