import React, { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, Play, Save, Upload } from "lucide-react";
import type { Project } from "../types";
import { generateExportHtml } from "../utils/exportHtml";

type Code = { customHtml: string; customCss: string; customJavaScript: string };
const fields = [
  { id: "customHtml", label: "HTML", hint: "Markup placed over the game scene. Use CSS to position it." },
  { id: "customCss", label: "CSS", hint: "Styles for the game. Existing visual themes stay available." },
  { id: "customJavaScript", label: "JavaScript", hint: "Runs after the game starts. Cavebot.state, Cavebot.showDialogue(text, title), Cavebot.goToScene(id) and Cavebot.openInventory() are available." },
] as const;
const codeFrom = (project: Project): Code => ({
  customHtml: project.globalSettings.customHtml || "",
  customCss: project.globalSettings.customCss || "",
  customJavaScript: project.globalSettings.customJavaScript || "",
});

export const GamePreview: React.FC<{ html: string; title?: string }> = ({ html, title = "Game preview" }) => (
  <iframe className="studio-game-preview" title={title} srcDoc={html}
    sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock" allow="autoplay; fullscreen" />
);

export const GameCodeWorkspace: React.FC<{
  project: Project;
  onSave: (code: Code) => void;
  onExportHtml: () => void;
  onExportPackage: () => void;
}> = ({ project, onSave, onExportHtml, onExportPackage }) => {
  const [draft, setDraft] = useState(() => codeFrom(project));
  const [active, setActive] = useState<keyof Code>("customCss");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const savedCode = codeFrom(project);
  const dirty = fields.some(field => draft[field.id] !== savedCode[field.id]);
  useEffect(() => {
    setDraft(codeFrom(project));
  }, [project.id, project.globalSettings.customHtml, project.globalSettings.customCss, project.globalSettings.customJavaScript]);
  const save = () => {
    if (fields.some(field => draftRef.current[field.id] !== (project.globalSettings[field.id] || ""))) onSave(draftRef.current);
    setSaved(true);
  };
  const run = () => {
    save();
    try {
      setPreview(generateExportHtml({ ...project, globalSettings: { ...project.globalSettings, ...draftRef.current } }, { preserveAssetSources: true }));
      setError("");
    } catch (err) { setError(`Preview could not start: ${String(err)}`); }
  };
  const field = fields.find(field => field.id === active)!;
  return (
    <div className="studio-code-workspace">
      <div className="studio-code-columns">
        <section className="studio-code-source" aria-label="Game code">
          <header><h2>Game code</h2><button type="button" onClick={save}><Save size={16} /> Save code</button></header>
          <div className="studio-code-tabs" role="tablist" aria-label="Code language">
            {fields.map(field => <button key={field.id} type="button" role="tab" aria-selected={active === field.id}
              aria-controls="game-code-input" onClick={() => setActive(field.id)}>{field.label}</button>)}
          </div>
          <p className="studio-code-hint" id="game-code-hint">{field.hint}</p>
          <textarea id="game-code-input" aria-label={`${field.label} source`} aria-describedby="game-code-hint" spellCheck={false}
            value={draft[active]} onChange={event => { setDraft({ ...draft, [active]: event.target.value }); setSaved(false); }}
            onBlur={save} />
          <footer><span role="status">{dirty ? "Changes save when you leave the field." : saved ? "Code saved with your project." : "Saved with your project. Visual editing stays available."}</span>
            <label><Upload size={14} /> Import code<input type="file" accept=".html,.htm,.css,.js,.mjs,.txt" hidden
              onChange={async event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 1024 * 1024) throw new Error("Choose a code file smaller than 1 MB.");
                  const text = await file.text();
                  const target = /\.css$/i.test(file.name) ? "customCss" : /\.m?js$/i.test(file.name) ? "customJavaScript" : /\.html?$/i.test(file.name) ? "customHtml" : active;
                  const updated = { ...draftRef.current, [target]: text };
                  setDraft(updated); setActive(target); onSave(updated); setError("");
                } catch (err) { setError(String(err)); }
                finally { input.value = ""; }
              }} /></label>
          </footer>
        </section>
        <section className="studio-code-preview" aria-label="Code preview">
          <header><h2>Preview</h2><button type="button" onClick={run}><Play size={16} /> Run preview</button></header>
          {preview ? <GamePreview html={preview} title="Code game preview" /> : <div className="studio-code-preview-empty"><Play size={32} /><p>Run preview to test your game and code together.</p><button type="button" onClick={run}>Run preview</button></div>}
          <p className="studio-code-hint">Preview restarts when you run it. Player progress here is temporary.</p>
          {error && <p role="alert">{error}</p>}
        </section>
      </div>
      <footer className="studio-code-export"><span>HTML, CSS and JavaScript are optional. Visual editing stays available.</span><div>
        <button type="button" onClick={() => { save(); onExportHtml(); }}><Download size={16} /> Download HTML</button>
        <button type="button" onClick={() => { save(); onExportPackage(); }}><FolderOpen size={16} /> Export project + files</button>
      </div></footer>
    </div>
  );
};
