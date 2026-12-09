import React, { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Layers, Plus } from "lucide-react";
import type { Scene, SceneObject } from "../types";
export const SceneFilmstrip: React.FC<{
  scenes: Scene[]; currentId: string; onSelect: (id: string) => void;
  onAdd: () => void; onManage: () => void; sourceFor: (object: SceneObject) => string;
}> = ({ scenes, currentId, onSelect, onAdd, onManage, sourceFor }) => {
  const itemsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = itemsRef.current;
    items?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentId]);
  useEffect(() => {
    const items = itemsRef.current;
    if (!items) return;
    const wheel = (event: WheelEvent) => {
      // Keep trackpad horizontal gestures and browser zoom native.
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? items.clientWidth : 1);
      const next = Math.max(0, Math.min(items.scrollWidth - items.clientWidth, items.scrollLeft + delta));
      if (next !== items.scrollLeft) { event.preventDefault(); items.scrollLeft = next; }
    };
    items.addEventListener("wheel", wheel, { passive: false });
    return () => items.removeEventListener("wheel", wheel);
  }, []);
  const scroll = (direction: number) => {
    const items = itemsRef.current;
    if (items) items.scrollBy({ left: direction * items.clientWidth * 0.8, behavior: "smooth" });
  };
  return <section className="studio-scene-filmstrip" aria-label="Scenes" onPointerDown={event => event.stopPropagation()}>
    <header><strong>Scenes <small>({scenes.length})</small></strong><div className="studio-scene-filmstrip__controls">
      <button type="button" onClick={() => scroll(-1)} aria-label="Scroll scenes left"><ChevronLeft size={16} /></button>
      <button type="button" onClick={() => scroll(1)} aria-label="Scroll scenes right"><ChevronRight size={16} /></button>
      <button type="button" onClick={onManage}><Layers size={14} /> Manage scenes</button>
    </div></header>
    <div className="studio-scene-filmstrip__items" ref={itemsRef} role="group" aria-label="Scene thumbnails" tabIndex={0}
      onKeyDown={event => {
        const items = itemsRef.current;
        if (!items || event.target !== items) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); scroll(event.key === "ArrowRight" ? 1 : -1); }
        if (event.key === "Home" || event.key === "End") { event.preventDefault(); items.scrollTo({ left: event.key === "End" ? items.scrollWidth : 0 }); }
      }}>
      {scenes.map(scene => {
        const backdrop = scene.objects.reduce<SceneObject | undefined>((largest, object) =>
          !object.hidden && !object.isText && sourceFor(object) && (!largest || object.width * object.height > largest.width * largest.height) ? object : largest, undefined);
        const src = backdrop ? sourceFor(backdrop) : "";
        return <button type="button" key={scene.id} aria-label={`Edit scene ${scene.name}`}
          aria-pressed={currentId === scene.id} onClick={() => onSelect(scene.id)}>
          <span className="studio-scene-filmstrip__thumbnail" style={{ backgroundColor: scene.backgroundColor || "#131724" }}>
            {src ? <img src={src} alt="" loading="lazy" /> : <Layers size={24} />}
          </span><span>{scene.name}</span></button>;
      })}
      <button type="button" onClick={onAdd} className="studio-scene-filmstrip__add"><Plus size={22} /><span>New scene</span></button>
    </div>
  </section>;
};
