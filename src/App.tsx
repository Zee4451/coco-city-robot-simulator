import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Engine } from "./engine/engine";
import { useUI } from "./engine/store";
import { Menu, PauseMenu } from "./ui/Menu";
import { Hud } from "./ui/Hud";
import { Dashboard } from "./ui/Dashboard";
import { MapView } from "./ui/MapView";
import { Btn, Panel } from "./ui/common";
import { PasswordGate } from "./ui/PasswordGate";
import { PlayerAuthGate } from "./ui/PlayerAuthGate";
import { BattleView } from "./ui/BattleView";

class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() {
    return this.state.error ? <Failure message={this.state.error} /> : this.props.children;
  }
}

const Failure = ({ message }: { message: string }) => (
  <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950 p-6">
    <Panel className="max-w-md text-center">
      <h2 className="text-xl font-bold text-pink-400">Something went wrong</h2>
      <p className="my-3 text-sm text-slate-300">{message}</p>
      <Btn tone="primary" onClick={() => location.reload()}>Reload</Btn>
    </Panel>
  </div>
);

function MapOverlay({ engine }: { engine: Engine }) {
  const [range, setRange] = useState(420);
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 p-4">
      <Panel className="flex h-full w-full max-w-5xl flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="mr-auto"><b>Navigation map</b><div className="text-xs text-slate-400">Click anywhere to plan a route · press Q for autonomy</div></div>
          <Btn onClick={() => setRange((r) => Math.max(90, r / 1.5))}>＋</Btn>
          <Btn onClick={() => setRange((r) => Math.min(760, r * 1.5))}>－</Btn>
          <Btn tone="primary" onClick={() => useUI.setState({ panel: "none" })}>Close</Btn>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl"><MapView engine={engine} range={range} follow={range < 600} interactive /></div>
      </Panel>
    </div>
  );
}

function Game({ onEnterBattle }: { onEnterBattle: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const screen = useUI((s) => s.screen), progress = useUI((s) => s.progress), text = useUI((s) => s.loadingText);
  const error = useUI((s) => s.error), panel = useUI((s) => s.panel), uiScale = useUI((s) => s.settings.uiScale);

  useEffect(() => {
    const e = new Engine();
    let cancelled = false;
    // deferred so React strict-mode double mounting never creates two simulations
    const id = setTimeout(() => {
      e.init(host.current!).then(() => { if (!cancelled) setEngine(e); }).catch((err: Error) => {
        console.error(err);
        useUI.setState({ error: err.message || "The simulator failed to start." });
      });
    }, 0);
    (window as unknown as { coco: Engine }).coco = e;
    return () => { cancelled = true; clearTimeout(id); e.dispose(); };
  }, []);

  return (
    <main className="fixed inset-0 overflow-hidden bg-slate-950">
      <div ref={host} className="absolute inset-0" />
      {engine && screen !== "loading" && (
        <div className="pointer-events-none absolute left-0 top-0" style={{ width: `${100 / uiScale}%`, height: `${100 / uiScale}%`, transform: `scale(${uiScale})`, transformOrigin: "0 0" }}>
          {screen === "menu" && <div className="pointer-events-auto absolute inset-0"><Menu engine={engine} onEnterBattle={onEnterBattle} /></div>}
          {(screen === "playing" || screen === "paused") && <Hud engine={engine} />}
          {screen === "playing" && panel === "dashboard" && <div className="pointer-events-auto absolute inset-0"><Dashboard engine={engine} /></div>}
          {screen === "playing" && panel === "map" && <div className="pointer-events-auto absolute inset-0"><MapOverlay engine={engine} /></div>}
          {screen === "paused" && <div className="pointer-events-auto absolute inset-0"><PauseMenu engine={engine} /></div>}
        </div>
      )}
      {screen === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 text-white">
          <div className="text-5xl font-black tracking-tight">COCO<span className="text-pink-500"> CITY</span></div>
          <div className="mt-2 text-sm text-slate-400">One Robot. One City. Endless Deliveries.</div>
          <div className="mt-8 h-2 w-72 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-pink-500 transition-all" style={{ width: `${progress * 100}%` }} /></div>
          <div className="mt-3 text-xs text-slate-400">{text} · {Math.round(progress * 100)}%</div>
        </div>
      )}
      {error && <Failure message={error} />}
    </main>
  );
}

function AppShell() {
  const [view, setView] = useState<"city" | "battle">("city");
  return view === "battle"
    ? <BattleView onExit={() => setView("city")} />
    : <Game onEnterBattle={() => setView("battle")} />;
}

export default function App() {
  return <Boundary><PasswordGate><PlayerAuthGate><AppShell /></PlayerAuthGate></PasswordGate></Boundary>;
}
