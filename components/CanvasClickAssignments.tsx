import React from "react";
import type { Project, Scene, SceneObject, InteractionType } from "../types";
import { responseChoiceGroups } from "../utils/pointClickActions";

type Option = { id: string; name: string };

export function CanvasClickAssignments({ object, project, scene, onUpdate, onAdvanced, onSequence }: {
  object: SceneObject;
  project: Project;
  scene: Scene;
  onUpdate: (updates: Partial<SceneObject>) => void;
  onAdvanced: () => void;
  onSequence: () => void;
}) {
  const action = object.interaction;
  const choose = (label: string, field: keyof SceneObject, options: Option[], empty = "Choose…") => {
    const value = String(object[field] || "");
    return <label className="studio-click-assignment__field">{label}
      <select value={value} onChange={event => onUpdate({ [field]: event.target.value })}>
        <option value="">{empty}</option>
        {value && !options.some(option => option.id === value) && <option value={value}>Unavailable target: {value}</option>}
        {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
      {!options.length && <small>No {label.toLowerCase()} available yet. Add one in Game data or use More options.</small>}
    </label>;
  };
  const message = (label = "Message") => <label className="studio-click-assignment__field">{label}
    <textarea rows={2} value={object.interactionData || ""}
      onChange={event => onUpdate({ interactionData: event.target.value })} placeholder="What should the player see?" />
  </label>;
  let target: React.ReactNode = null;
  if (action === "scene_change") target = choose("Destination scene", "interactionData", project.scenes);
  else if (action === "dialogue") target = <>
    {choose("Conversation", "dialogueTreeId", project.dialogueTrees || [], "Simple text")}
    {!object.dialogueTreeId && message("Click message")}
  </>;
  else if (action === "collect" || action === "give-item") target = <>
    {choose("Item to give", "giveItemId", project.inventoryItems || [])}{message("Pickup message")}
  </>;
  else if (action === "open_ui" || action === "close_ui") target = choose("Screen", "targetUiId", project.uiMenus || [], action === "close_ui" ? "Close top screen" : "Choose a screen…");
  else if (["sound", "play_cutscene", "run_script"].includes(action)) {
    const type = action === "sound" ? "audio" : action === "play_cutscene" ? "video" : "script";
    target = choose(`${type === "audio" ? "Sound" : type === "video" ? "Video" : "Script"} asset`, action === "run_script" ? "scriptAssetId" : "interactionData", project.assets.filter(asset => asset.type === type));
  } else if (["show_object", "hide_object", "toggle_object"].includes(action)) target = choose("Target object", "interactionData", scene.objects);
  else if (["start_quest", "complete_quest"].includes(action)) target = choose("Quest", "interactionData", project.quests || []);
  else if (action === "complete_quest_objective") target = choose("Quest step", "interactionData", (project.quests || []).flatMap(quest => (quest.objectives || []).map(step => ({ id: step.id, name: `${quest.name}: ${step.description || step.type}` }))));
  else if (["show_lore_entry", "unlock_lore_entry"].includes(action)) target = choose("Lore entry", "interactionData", (project.loreEntries || []).map(entry => ({ id: entry.id, name: entry.title })));
  else if (["set_flag", "clear_flag", "toggle_flag"].includes(action)) target = choose("Story flag", "interactionData", (project.gameFlags || []).map(flag => ({ id: flag, name: flag })));
  else if (action === "link") target = <label className="studio-click-assignment__field">Link URL
    <input type="url" value={object.interactionData || ""} placeholder="https://…" onChange={event => onUpdate({ interactionData: event.target.value })} />
  </label>;
  else if (["skill_check", "modify_number", "gift_item", "advance_day"].includes(action)) target = <p>Configure this action in <button type="button" onClick={onAdvanced}>More options</button>.</p>;

  return <section className="studio-click-assignment" aria-label="Click assignment" onPointerDown={event => event.stopPropagation()}>
    <header><strong title={object.name}>When clicked: {object.name || "Selected object"}</strong>
      <button type="button" onClick={onAdvanced}>More options</button>
    </header>
    <div className="studio-click-assignment__fields">
      <label className="studio-click-assignment__field">Action
        <select value={action} onChange={event => onUpdate({ interaction: event.target.value as InteractionType })}>
          <option value="none">No action</option>
          {responseChoiceGroups.map(group => <optgroup key={group.label} label={group.label}>
            {group.choices.map(choice => <option key={choice.interaction} value={choice.interaction}>{choice.label}</option>)}
          </optgroup>)}
        </select>
      </label>
      {target}
    </div>
    <footer>
      <button type="button" onClick={onSequence}>Action sequence{object.clickResponses?.length ? ` (${object.clickResponses.length + 1} steps)` : "…"}</button>
      <details><summary>Requirements & timing</summary><div className="studio-click-assignment__requirements">
        {choose("Required item", "requireItemId", project.inventoryItems || [], "No item required")}
        {object.requireItemId && <label><input type="checkbox" checked={!!object.consumeRequiredItem} onChange={event => onUpdate({ consumeRequiredItem: event.target.checked })} /> Consume required item</label>}
        <label><input type="checkbox" checked={!!object.triggerOnce} onChange={event => onUpdate({ triggerOnce: event.target.checked })} /> Run once</label>
        <label><input type="checkbox" checked={!!object.triggerOnEnter} onChange={event => onUpdate({ triggerOnEnter: event.target.checked })} /> Run on hover</label>
        <label><input type="checkbox" checked={!!object.ignoreClicks} onChange={event => onUpdate({ ignoreClicks: event.target.checked })} /> Let clicks pass through</label>
        <button type="button" onClick={onAdvanced}>Edit conditions, cursor & sound</button>
      </div></details>
      {!!object.conditions?.length && <small>{object.conditions.length} condition(s) apply</small>}
    </footer>
    {object.ignoreClicks && <p className="studio-click-assignment__notice">Clicks pass through this object. <button type="button" onClick={() => onUpdate({ ignoreClicks: false })}>Enable clicks</button></p>}
    {object.locked && <p className="studio-click-assignment__notice">Position is locked; click actions can still be edited here.</p>}
  </section>;
}
