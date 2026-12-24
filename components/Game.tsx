"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { Engine } from "@/game/client/engine";
import { useCloud } from "@/game/client/cloud";
import { readQuality, writeQuality, type Quality } from "@/game/client/quality";
import { useGame } from "@/game/client/store";
import Hud from "./Hud";
import Menu from "./Menu";

/** Смена качества пересоздаёт сцену целиком: так ничего не остаётся в памяти видеокарты. */
export default function Game() {
  const [quality, setQuality] = useState<Quality | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuality(readQuality())); return () => clearTimeout(t); }, []);
  return quality && <Stage key={quality} quality={quality} onQuality={(q) => { writeQuality(q); setQuality(q); }} />;
}

function Stage({ quality, onQuality }: { quality: Quality; onQuality: (q: Quality) => void }) {
  const uid = useCloud().uid, phase = useGame().phase;
  const canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null), [ready, setReady] = useState(false), [error, setError] = useState("");

  useEffect(() => {
    let alive = true, mine: Engine | null = null;
    const fail = (e: unknown) => { console.error(e); if (alive) setError("Не удалось запустить 3D. Включи аппаратное ускорение в настройках браузера и обнови страницу."); };
    // Three.js грузим только в браузере, отдельным куском.
    import("@/game/client/engine").then(({ Engine }) => {
      if (!alive || !canvas.current || !labels.current) return;
      mine = new Engine(canvas.current, labels.current, quality, () => { if (alive) setReady(true); }, fail);
      if (new URLSearchParams(location.search).has("debug")) Object.assign(window, { game: mine });
      setEngine(mine);
    }).catch(fail);
    return () => { alive = false; mine?.dispose(); };
  }, [quality]);

  return (
    <main className="fixed inset-0 overflow-hidden select-none">
      <canvas ref={canvas} className="block h-full w-full" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden" />
      {phase === "play" && engine && <Hud engine={engine} />}
      <AnimatePresence>
        {phase === "menu" && <Menu ready={ready} error={error} quality={quality} onQuality={onQuality} onSkin={(i) => engine?.preview(i)} onStart={async (name, skin, sex) => { engine?.start(name, skin, uid, sex); }} />}
      </AnimatePresence>
    </main>
  );
}
