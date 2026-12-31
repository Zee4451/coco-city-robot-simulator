import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Engine } from "../engine/engine";
import type { LeaderboardData, LeaderboardRow } from "../engine/leaderboard";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { Btn, Label } from "./common";

const swatchHex = (livery: number) => `#${(livery & 0xffffff).toString(16).padStart(6, "0")}`;

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="text-base leading-none" title="1st">🥇</span>;
  if (rank === 2) return <span className="text-base leading-none" title="2nd">🥈</span>;
  if (rank === 3) return <span className="text-base leading-none" title="3rd">🥉</span>;
  return <span className="font-mono text-xs text-slate-400">#{rank}</span>;
}

function OperatorRow({ row, highlight = false }: { row: LeaderboardRow; highlight?: boolean }) {
  return (
    <tr
      className={cn(
        "border-b border-white/6 text-xs transition",
        highlight || row.isMe
          ? "bg-pink-500/12 text-white ring-1 ring-inset ring-pink-400/35"
          : "text-slate-200 hover:bg-white/5",
        row.rank === 1 && !(highlight || row.isMe) && "bg-amber-400/6",
      )}
    >
      <td className="w-10 py-2 pl-2 text-center align-middle">
        <RankBadge rank={row.rank} />
      </td>
      <td className="max-w-[155px] py-2 pr-2 align-middle">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
            style={{ backgroundColor: swatchHex(row.livery) }}
          />
          <span className="truncate font-semibold">{row.name}</span>
          {row.isMe && (
            <span className="shrink-0 rounded bg-pink-500/25 px-1 py-px text-[9px] font-bold uppercase tracking-wider text-pink-200">
              You
            </span>
          )}
        </div>
      </td>
      <td className="py-2 pr-2 text-right align-middle font-mono font-bold tabular-nums text-cyan-300">
        {row.skillScore.toFixed(1)}
      </td>
      <td className="py-2 pr-2 text-right align-middle font-mono tabular-nums text-amber-200">
        {row.avgRating.toFixed(1)}
      </td>
      <td className="py-2 pr-2 text-right align-middle font-mono tabular-nums text-slate-300">
        {row.deliveries}
      </td>
      <td className="py-2 pr-2 text-right align-middle font-mono tabular-nums text-emerald-300">
        {Math.round(row.onTimeRate * 100)}%
      </td>
    </tr>
  );
}

export function Leaderboard({ engine, onClose }: { engine: Engine; onClose?: () => void }) {
  const lb = useUI((s) => s.leaderboard);
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(!lb.name);
  const [draft, setDraft] = useState(lb.name);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setDraft(lb.name);
    if (!lb.name) setEditing(true);
  }, [lb.name]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await engine.leaderboard.fetchBoard(50);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [engine]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (cleaned.length < 2 || cleaned.length > 20) {
      setErr("Use 2–20 characters.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const res = await engine.leaderboard.setNickname(cleaned);
      if (!res.ok) {
        setErr(res.error ?? "Could not save nickname.");
        return;
      }
      setEditing(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const source = data?.source ?? lb.source;
  const rows = data?.rows ?? [];
  const me = data?.me ?? null;
  const meInRows = me ? rows.some((r) => r.isMe || r.playerId === me.playerId) : false;

  return (
    <div className="space-y-3 text-slate-100">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <Label>Top Operators</Label>
          <h2 className="text-xl font-black leading-tight">Table Toppers</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ring-1",
              source === "online"
                ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/35"
                : "bg-white/8 text-slate-300 ring-white/15",
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                source === "online" ? "bg-emerald-400" : "bg-slate-400",
              )}
            />
            {source === "online" ? "Live Global" : "Local Preview"}
          </span>
          <Btn
            className="px-2 py-1 text-xs"
            title="Refresh rankings"
            aria-label="Refresh rankings"
            disabled={loading}
            onClick={() => void load()}
          >
            <span className={loading ? "inline-block animate-spin" : "inline-block"}>↻</span>
          </Btn>
          {onClose && (
            <Btn className="px-2 py-1 text-xs" title="Close" aria-label="Close leaderboard" onClick={onClose}>
              ✕
            </Btn>
          )}
        </div>
      </div>

      {/* Inline Nickname Editor */}
      <div className="rounded-xl bg-white/6 p-2.5 ring-1 ring-white/10">
        {editing ? (
          <form onSubmit={saveName} className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{lb.name ? "Edit operator nickname" : "Set a nickname to auto-rank deliveries"}</span>
              {lb.name && (
                <button
                  type="button"
                  className="text-slate-400 hover:text-white"
                  onClick={() => {
                    setDraft(lb.name);
                    setErr("");
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                maxLength={20}
                value={draft}
                placeholder="Your callsign (2–20 chars)"
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (err) setErr("");
                }}
                onKeyDown={(e) => e.stopPropagation()}
                className="min-w-0 flex-1 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 ring-1 ring-white/15 focus:outline-none focus:ring-pink-400/70"
              />
              <Btn tone="primary" type="submit" disabled={saving} className="px-3 py-1.5 text-xs">
                {saving ? "Saving…" : "Save"}
              </Btn>
            </div>
            {err && <div className="text-[11px] text-rose-300">{err}</div>}
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30"
                style={{ backgroundColor: swatchHex(lb.livery) }}
              />
              <span className="truncate font-semibold">{lb.name}</span>
              {lb.rank != null && (
                <span className="shrink-0 font-mono text-[11px] text-cyan-300">
                  #{lb.rank} / {lb.totalPlayers} · {lb.skillScore.toFixed(1)}
                </span>
              )}
            </div>
            <Btn className="px-2 py-1 text-[11px]" onClick={() => setEditing(true)}>
              Edit
            </Btn>
          </div>
        )}
      </div>

      {/* Formula caption */}
      <p className="text-[11px] leading-snug text-slate-400">
        Anti-grind Skill Score · Rating + On-time + Clean runs + Challenges (Observe mode excluded)
      </p>

      {/* Ranked Table */}
      <div className="overflow-hidden rounded-xl bg-slate-900/60 ring-1 ring-white/10">
        {loading && rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-400">Loading Table Toppers…</div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <div className="text-sm font-semibold text-slate-200">No ranked deliveries yet</div>
            <div className="mt-1 text-xs text-slate-400">
              Complete a delivery in Shift, Free Roam, or Challenge mode to claim #1.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pl-2 text-center">#</th>
                  <th className="py-2 pr-2 text-left">Operator</th>
                  <th className="py-2 pr-2 text-right">Score</th>
                  <th className="py-2 pr-2 text-right">Avg ★</th>
                  <th className="py-2 pr-2 text-right">Runs</th>
                  <th className="py-2 pr-2 text-right">On-Time</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <OperatorRow key={row.playerId} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Sticky summary if player is outside the displayed rows */}
        {me && !meInRows && (
          <div className="sticky bottom-0 overflow-x-auto border-t border-pink-400/35 bg-slate-950/95 backdrop-blur-md">
            <table className="w-full min-w-[360px] border-collapse">
              <tbody>
                <OperatorRow row={{ ...me, isMe: true }} highlight />
              </tbody>
            </table>
          </div>
        )}
      </div>

      {source === "offline" && (
        <div className="text-[10px] leading-snug text-slate-500">
          Offline preview — your runs are saved locally and auto-sync when the global API is configured.
        </div>
      )}
    </div>
  );
}
