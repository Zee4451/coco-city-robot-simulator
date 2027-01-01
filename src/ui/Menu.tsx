import { useState } from "react";
import type { Engine } from "../engine/engine";
import { useUI, type GameMode } from "../engine/store";
import { CHALLENGES } from "../gameplay/missions";
import { Controls, SettingsPanel } from "./Settings";
import { Leaderboard } from "./Leaderboard";
import { Btn, Label, Panel } from "./common";
import { LIVERIES } from "../engine/settings";

const MODES: [GameMode, string, string][] = [
  ["shift", "Delivery Shift", "Consecutive orders from real neighbourhood restaurants"],
  ["free", "Free Roam", "Explore Downtown Santa Monica at your own pace"],
  ["training", "Training", "Learn driving, cargo, sensors and autonomy"],
  ["observe", "Autonomous Observation", "Watch the robot navigate; intervene any time"],
];

export function Menu({ engine, onEnterBattle }: { engine: Engine; onEnterBattle?: () => void }) {
  const save = useUI((s) => s.save), quality = useUI((s) => s.settings.quality), livery = useUI((s) => s.settings.livery);
  const [tab, setTab] = useState<"none" | "challenges" | "toppers" | "settings" | "controls">("none");
  const toggle = (t: typeof tab) => setTab(tab === t ? "none" : t);

  return (
    <div className="absolute inset-0 overflow-y-auto bg-gradient-to-r from-slate-950/92 via-slate-950/55 to-transparent">
      <div className="flex min-h-full flex-wrap items-center gap-6 p-4 sm:p-6 md:p-12">
        <div className="w-full max-w-md text-white">
          <div className="text-xs font-bold uppercase tracking-[0.4em] text-pink-400">Delivery Robot Simulator</div>
          <h1 className="mt-1 text-4xl font-black leading-none tracking-tight sm:text-6xl">COCO<span className="text-pink-500"> CITY</span></h1>
          <p className="mt-2 text-base text-slate-300 sm:mt-3 sm:text-lg">One Robot. One City. Endless Deliveries.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
            <span className="mr-1 text-xs font-bold uppercase tracking-widest text-slate-400">Your robot</span>
            {LIVERIES.map(([name, hex]) => (
              <button key={hex} title={name} aria-label={name} onClick={() => engine.applySettings({ ...useUI.getState().settings, livery: hex })} className={`h-10 w-10 rounded-full ring-2 transition ${livery === hex ? "scale-110 ring-white" : "ring-white/20 hover:ring-white/60"}`} style={{ background: `linear-gradient(#${hex.toString(16).padStart(6, "0")} 55%, #f1f0f3)` }} />
            ))}
          </div>
          <Btn tone="primary" className="mt-3 w-full py-3.5 text-lg" onClick={() => engine.start("shift")}>▶ Play</Btn>
          {onEnterBattle && (
            <button
              onClick={onEnterBattle}
              className="group mt-2.5 flex w-full items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-pink-600 via-rose-500 to-orange-500 px-4 py-3 text-left text-white shadow-lg shadow-pink-600/25 ring-1 ring-white/25 transition hover:brightness-110 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-center gap-2 font-black tracking-tight">
                  <span>⚔ Smash Kart Battle</span>
                  <span className="rounded-full bg-black/30 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200 ring-1 ring-white/20">
                    Multiplayer · Arena
                  </span>
                </div>
                <div className="text-[11px] text-white/85">Fast 60 FPS kart combat · rockets, mines, shields &amp; bots</div>
              </div>
              <span className="text-lg font-black opacity-85 transition group-hover:translate-x-0.5">→</span>
            </button>
          )}
          <div className="mt-3 space-y-2">
            {MODES.map(([id, name, desc]) => (
              <button key={id} onClick={() => engine.start(id)} className="group block w-full rounded-xl bg-white/6 px-4 py-2.5 text-left ring-1 ring-white/10 transition hover:bg-white/14 hover:ring-pink-400/60">
                <div className="font-bold">{name}<span className="float-right text-pink-400 opacity-0 group-hover:opacity-100">→</span></div>
                <div className="text-xs text-slate-400">{desc}</div>
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Btn onClick={() => toggle("challenges")}>Challenges</Btn>
            <Btn onClick={() => toggle("toppers")}>Toppers</Btn>
            <Btn onClick={() => toggle("settings")}>Settings</Btn>
            <Btn onClick={() => toggle("controls")}>Controls</Btn>
          </div>
          <div className="mt-4 flex gap-5 text-xs text-slate-400">
            <span><b className="text-white">{save.deliveries}</b> deliveries</span>
            <span><b className="text-white">${save.earnings.toFixed(2)}</b> earned</span>
            <span><b className="text-white">{(save.distance / 1000).toFixed(2)}</b> km</span>
            <span>Profile <b className="text-white">{quality.toUpperCase()}</b></span>
          </div>
          <p className="mt-4 text-[10px] leading-relaxed text-slate-500">Map data © OpenStreetMap contributors (ODbL). Elevation: USGS NED. Streets and building footprints come from map data; facades, heights without tags, storefronts, traffic and people are procedural. Unofficial fan-made simulation, not affiliated with Coco Robotics.</p>
        </div>
        {tab !== "none" && (
          <>
            <div className="fixed inset-0 z-20 bg-slate-950/60 backdrop-blur-sm md:hidden" onClick={() => setTab("none")} />
            <Panel className="fixed inset-3 z-30 overflow-y-auto md:static md:inset-auto md:z-auto md:max-h-[88vh] md:w-full md:max-w-lg">
              {tab !== "toppers" && (
                <div className="mb-2 flex items-center justify-end md:hidden">
                  <Btn className="px-2.5 py-1 text-xs" onClick={() => setTab("none")}>Close ✕</Btn>
                </div>
              )}
              {tab === "challenges" && (
                <div className="space-y-2">
                  <Label>Challenges · finish with a 3.5★ rating or better</Label>
                  {CHALLENGES.map((c) => (
                    <button key={c.id} onClick={() => engine.start("challenge", c.id)} className="block w-full rounded-xl bg-white/6 p-3 text-left hover:bg-white/12">
                      <div className="flex justify-between font-bold"><span>{c.name}</span>{save.challenges[c.id] && <span className="text-amber-300">★ {save.challenges[c.id]}</span>}</div>
                      <div className="text-xs text-slate-400">{c.desc}</div>
                    </button>
                  ))}
                </div>
              )}
              {tab === "toppers" && <Leaderboard engine={engine} onClose={() => setTab("none")} />}
              {tab === "settings" && <SettingsPanel engine={engine} />}
              {tab === "controls" && <Controls />}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

export function PauseMenu({ engine }: { engine: Engine }) {
  const [tab, setTab] = useState<"none" | "settings" | "controls">("none");
  return (
    <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-4 overflow-auto bg-slate-950/65 p-4 backdrop-blur-sm sm:p-6">
      <Panel className="w-full max-w-xs space-y-2 sm:w-64">
        <h2 className="mb-3 text-center text-2xl font-black">Paused</h2>
        <Btn tone="primary" className="w-full" onClick={() => engine.pause(false)}>Resume</Btn>
        <Btn className="w-full" onClick={() => engine.restart()}>Restart</Btn>
        <Btn className="w-full" onClick={() => setTab(tab === "settings" ? "none" : "settings")}>Settings</Btn>
        <Btn className="w-full" onClick={() => setTab(tab === "controls" ? "none" : "controls")}>Controls</Btn>
        <Btn className="w-full" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}))}>Toggle fullscreen</Btn>
        <Btn tone="danger" className="w-full" onClick={() => engine.toMenu()}>Main menu</Btn>
      </Panel>
      {tab !== "none" && <Panel className="max-h-[88vh] w-full max-w-lg overflow-y-auto">{tab === "settings" ? <SettingsPanel engine={engine} /> : <Controls />}</Panel>}
    </div>
  );
}
