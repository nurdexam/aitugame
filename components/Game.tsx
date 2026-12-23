"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { Engine } from "@/game/client/engine";
import { useHud } from "@/game/client/hudStore";
import Hud from "./Hud";
import type { SocialBridge } from "@/game/client/socialBridge";
import Menu from "./Menu";
import Rpg from "./Rpg";
import Social from "./Social";

export default function Game() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [running, setRunning] = useState<Engine | null>(null);
  const [bridge, setBridge] = useState<SocialBridge | null>(null);
  const phase = useHud().phase;

  useEffect(() => {
    let alive = true;
    // Three.js грузим только в браузере, отдельным чанком.
    import("@/game/client/engine")
      .then(({ Engine }) => {
        if (!alive || !canvas.current || !labels.current) return;
        engine.current = new Engine(canvas.current, labels.current);
        if (new URLSearchParams(location.search).has("debug")) Object.assign(window, { game: engine.current });
        setReady(true);
      })
      .catch((e) => {
        console.error(e);
        if (alive) setError("Не удалось запустить 3D. Включи аппаратное ускорение в настройках браузера и обнови страницу.");
      });
    return () => {
      alive = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  return (
    <main className="fixed inset-0 select-none overflow-hidden">
      <canvas ref={canvas} className="block h-full w-full" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden" />
      {phase === "play" && <Hud onResume={() => engine.current?.lock()} />}
      {phase === "play" && running && <Rpg engine={running} />}
      {phase === "play" && bridge && <Social bridge={bridge} />}
      <AnimatePresence>
        {phase === "menu" && <Menu ready={ready} error={error} onStart={(name, color) => {
          engine.current?.start(name, color);
          setRunning(engine.current);
          setBridge(engine.current?.social ?? null);
        }} />}
      </AnimatePresence>
    </main>
  );
}
