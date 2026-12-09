import React, { useEffect, useRef, useState } from "react";
import type { Project } from "../types";
import type { TransferResult } from "../utils/gameTransfer";

export function GameTransferDialog({ project, onOpen, onClose }: { project: Project; onOpen: (project: Project) => void; onClose: () => void }) {
  const [pending, setPending] = useState<TransferResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    closeRef.current?.focus();
    return () => previous?.focus();
  }, []);
  const download = (bytes: BlobPart, filename: string, type: string) => {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportFile = async (format: "twine" | "gb") => {
    setBusy(true); setError(""); setMessage("");
    try {
      const adapter = await import("../utils/gameTransfer");
      const name = project.name.replace(/[^a-z0-9_-]/gi, "_");
      if (format === "twine") download(adapter.exportTwine(project), `${name}_twine.html`, "text/html");
      else download(new Uint8Array(await adapter.exportGBStudio(project)).buffer, `${name}_gbstudio.zip`, "application/zip");
      setMessage(format === "twine" ? "Twine file downloaded. In Twine, choose Import, select the HTML, then Play. Keep the Cavebot Transfer Data passage for the return trip." : "GB Studio ZIP downloaded. Extract the entire ZIP, then open project.gbsproj in GB Studio 4.3.2. Keep the cavebot folder when zipping it for the return trip.");
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); }
    finally { setBusy(false); }
  };
  const importFiles = async (selected: FileList | null) => {
    if (!selected?.length) return;
    const files = Array.from(selected);
    setBusy(true); setPending(null); setError(""); setMessage("");
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 256 * 1024 * 1024) throw new Error("Selected files exceed the 256 MB transfer limit.");
      const adapter = await import("../utils/gameTransfer");
      let result: TransferResult;
      if (files.length === 1 && /\.(html?|twee|tw|txt)$/i.test(files[0].name)) {
        result = adapter.importTwine(await files[0].text(), /\.html?$/i.test(files[0].name));
      } else {
        let entries: Record<string, Uint8Array>;
        if (files.length === 1 && /\.zip$/i.test(files[0].name)) entries = adapter.unpackTransfer(new Uint8Array(await files[0].arrayBuffer()));
        else {
          const paths = files.map(f => f.webkitRelativePath || f.name);
          const roots = paths.filter(p => /\.gbsproj$/i.test(p));
          if (roots.length !== 1) throw new Error("Select the whole GB Studio project folder containing one .gbsproj file.");
          const prefix = roots[0].slice(0, roots[0].lastIndexOf("/") + 1);
          const pairs = await Promise.all(files.map(async (f, i) => [paths[i].slice(prefix.length), new Uint8Array(await f.arrayBuffer())] as const));
          entries = Object.fromEntries(pairs.filter((_p, i) => paths[i].startsWith(prefix)));
        }
        result = await adapter.importGBStudio(entries);
      }
      setPending(result);
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); }
    finally { setBusy(false); }
  };
  const button = "rounded-lg border border-neutral-600 bg-neutral-800 px-4 py-3 text-left text-sm font-bold text-white hover:border-cyan-300 disabled:opacity-50";
  return <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4" onClick={() => { if (!busy) onClose(); }}>
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="transfer-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-cyan-400/40 bg-neutral-950 p-6 text-neutral-100 shadow-2xl"
      onClick={e => e.stopPropagation()} onKeyDown={e => {
        if (e.key === "Escape" && !busy) onClose();
        if (e.key === "Tab") {
          const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [href]') || []).filter(el => el.getClientRects().length);
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
        }
      }}>
      <div className="flex items-start justify-between gap-4"><div><h2 id="transfer-title" className="text-xl font-black">Transfer between builders</h2><p className="mt-1 text-sm text-neutral-400">Cavebot ↔ Twine ↔ GB Studio · narrative conversion</p></div><button ref={closeRef} className={button} disabled={busy} onClick={onClose} aria-label="Close transfer dialog">×</button></div>
      <div className="my-5 rounded-xl border border-amber-300/25 bg-amber-300/5 p-4 text-sm leading-relaxed text-amber-100">
        <p className="font-bold">What carries across</p><p>Scenes, dialogue, choices, and scene links become an editable narrative edition. Custom scripts, conditions, inventory, quests, HUDs, physics, and audio need manual adaptation.</p>
        <p className="mt-2">GB Studio exports use a blank 160 × 144 background and up to eight choices per passage. Original art and Cavebot-only features stay in the recovery backup. This is a story bridge, not a full engine conversion.</p>
      </div>
      <h3 className="mb-2 font-bold">Send this game</h3><div className="grid gap-3 sm:grid-cols-2"><button className={button} disabled={busy} onClick={() => void exportFile("twine")}>Export for Twine (.html)<span className="mt-1 block text-xs font-normal text-neutral-400">Import in Twine to edit passages and links.</span></button><button className={button} disabled={busy} onClick={() => void exportFile("gb")}>Export for GB Studio (.zip)<span className="mt-1 block text-xs font-normal text-neutral-400">Native 4.3.2 project plus Cavebot recovery.</span></button></div>
      <h3 className="mb-2 mt-6 font-bold">Bring a game here</h3><div className="grid gap-3 sm:grid-cols-2"><label className={`${button} cursor-pointer`}>Choose story or ZIP<input disabled={busy} aria-label="Import Twine story or GB Studio ZIP" className="mt-2 block w-full text-xs" type="file" accept=".html,.htm,.twee,.tw,.txt,.zip,.gbsproj" onChange={e => { void importFiles(e.target.files); e.target.value = ""; }} /></label><label className={`${button} cursor-pointer`}>Choose GB Studio folder<input disabled={busy} aria-label="Import GB Studio folder" className="mt-2 block w-full text-xs" type="file" {...{ webkitdirectory: "", directory: "" }} onChange={e => { void importFiles(e.target.files); e.target.value = ""; }} /></label></div>
      <p className="mt-2 text-xs leading-relaxed text-neutral-400">Twine: Publish to File or Export as Twee. GB Studio: select the whole project folder, or ZIP it with assets and project resources. Imports are reviewed before opening.</p>
      {busy && <p role="status" className="mt-4 text-sm text-cyan-200">Preparing transfer…</p>}
      {message && <p role="status" className="mt-4 rounded-lg bg-cyan-300/10 p-3 text-sm text-cyan-100">{message}</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      {pending && <div className="mt-5 rounded-xl border border-emerald-400/40 p-4"><h3 className="font-bold">Review: {pending.project.name}</h3><p className="mt-2 text-sm">{pending.summary}</p><ul className="my-3 list-disc space-y-2 pl-5 text-xs text-amber-100">{Array.from(new Set(pending.warnings)).map(w => <li key={w}>{w}</li>)}</ul><p className="mb-3 text-xs text-neutral-400">Opening replaces the canvas. Undo returns to your current game.</p><button className={button} onClick={() => { onOpen(pending.project); onClose(); }}>Open transferred game</button></div>}
    </div>
  </div>;
}
