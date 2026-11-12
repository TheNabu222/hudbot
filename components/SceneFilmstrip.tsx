import React from "react";
import { Layers, Plus } from "lucide-react";
import type { Scene, SceneObject } from "../types";
export const SceneFilmstrip: React.FC<{
  scenes: Scene[]; currentId: string; onSelect: (id: string) => void;
  onAdd: () => void; onManage: () => void; sourceFor: (object: SceneObject) => string;
}> = ({ scenes, currentId, onSelect, onAdd, onManage, sourceFor }) => (
  <section className="studio-scene-filmstrip" aria-label="Scenes" onPointerDown={event => event.stopPropagation()}>
    <header><strong>Scenes</strong><button type="button" onClick={onManage}><Layers size={14} /> Manage scenes</button></header>
    <div className="studio-scene-filmstrip__items">
      {scenes.map(scene => {
        const backdrop = scene.objects.filter(object => !object.hidden && !object.isText && Boolean(sourceFor(object)))
          .sort((a, b) => b.width * b.height - a.width * a.height)[0];
        const src = backdrop ? sourceFor(backdrop) : "";
        return <button type="button" key={scene.id} aria-label={`Edit scene ${scene.name}`}
          aria-pressed={currentId === scene.id} onClick={() => onSelect(scene.id)}>
          <span className="studio-scene-filmstrip__thumbnail" style={{ backgroundColor: scene.backgroundColor || "#131724" }}>
            {src ? <img src={src} alt="" loading="lazy" /> : <Layers size={24} />}
          </span><span>{scene.name}</span></button>;
      })}
      <button type="button" onClick={onAdd} className="studio-scene-filmstrip__add"><Plus size={22} /><span>New scene</span></button>
    </div>
  </section>
);
