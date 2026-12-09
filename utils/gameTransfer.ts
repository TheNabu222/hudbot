import { strFromU8, strToU8, zipSync, unzipSync } from "fflate";
import type { Project, DialogueTree, SceneObject } from "../types";
import { createProjectPackage, readProjectPackage } from "./projectPackage";
import gbLicense from "./GB-STUDIO-LICENSE.txt?raw";

export type TransferLink = { id: string; text: string; target: string | null };
export type TransferPassage = {
  id: string; name: string; text: string; speaker: string; links: TransferLink[];
  sceneId?: string; treeId?: string; nodeId?: string;
};
export type TransferGraph = { name: string; start: string; passages: TransferPassage[] };
export type TransferResult = { project: Project; warnings: string[]; summary: string };
const META = "Cavebot Transfer Data";
const uid = () => crypto.randomUUID();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const TRANSFER_LIMITS = [
  "Scenes, dialogue text, choices, and scene links are converted into a narrative edition.",
  "Custom scripts, conditions, flags, inventory, quests, HUDs, physics, and audio do not run in the converted edition. Keep testing those in their original editor.",
  "GB Studio exports use a blank 160 × 144 background. Original artwork and all Cavebot data stay in the included recovery backup; native GB artwork needs adapting separately.",
  "Returning a Cavebot export restores its backup and applies supported text and link edits. Keep its transfer data alongside the project.",
];

export function projectToGraph(project: Project): TransferGraph {
  const sceneIds = new Map(project.scenes.map((s, i) => [s.id, `Scene ${i + 1}`]));
  const nodeIds = new Map<string, string>();
  project.dialogueTrees.forEach((t, ti) => t.nodes.forEach((n, ni) => nodeIds.set(`${t.id}\0${n.id}`, `Conversation ${ti + 1} Passage ${ni + 1}`)));
  const passages: TransferPassage[] = project.scenes.map(s => ({
    id: sceneIds.get(s.id)!, name: s.name, sceneId: s.id, speaker: "",
    text: s.objects.filter(o => o.isText && !o.hidden).map(o => o.textContent || "").join("\n\n"),
    links: s.objects.filter(o => !o.hidden).flatMap(o => {
      const responses = [o, ...(o.clickResponses || [])];
      return responses.flatMap((r, i) => {
        let target: string | undefined;
        if (r.interaction === "scene_change") target = sceneIds.get(r.interactionData || "");
        if (r.interaction === "dialogue") {
          const tree = project.dialogueTrees.find(t => t.id === r.dialogueTreeId);
          if (tree) target = nodeIds.get(`${tree.id}\0${tree.startNodeId || tree.nodes[0]?.id}`);
        }
        // Plain one-off dialogue becomes an editable passage too.
        if (r.interaction === "dialogue" && !r.dialogueTreeId && r.interactionData) target = `Message ${s.id} ${o.id} ${i}`;
        return target ? [{ id: i ? `${o.id}:response:${r.id}` : o.id, text: o.name || "Continue", target }] : [];
      });
    }),
  }));
  project.scenes.forEach(s => s.objects.forEach(o => [o, ...(o.clickResponses || [])].forEach((r, i) => {
    if (r.interaction === "dialogue" && !r.dialogueTreeId && r.interactionData) passages.push({
      id: `Message ${s.id} ${o.id} ${i}`, name: o.name, text: r.interactionData, speaker: "",
      links: [{ id: uid(), text: "Return", target: sceneIds.get(s.id)! }],
    });
  })));
  project.dialogueTrees.forEach(t => t.nodes.forEach(n => passages.push({
    id: nodeIds.get(`${t.id}\0${n.id}`)!, name: `${t.name}: ${n.speaker || "Passage"}`, text: n.text, speaker: n.speaker,
    treeId: t.id, nodeId: n.id,
    links: n.choices.map(c => ({ id: c.id, text: c.text, target: c.changeSceneId ? sceneIds.get(c.changeSceneId) || null : c.nextNodeId ? nodeIds.get(`${t.id}\0${c.nextNodeId}`) || null : null })),
  })));
  if (!passages.length) throw new Error("Add a scene or conversation before exporting.");
  return { name: project.name, start: sceneIds.get(project.currentSceneId) || passages[0].id, passages };
}

const object = (name: string, text: string, index = 0): SceneObject => ({
  id: uid(), name, src: "", x: 24, y: 24 + index * 52, width: 580, height: 44,
  rotation: 0, zIndex: index + 1, opacity: 1, locked: false, cursor: "pointer", animation: "none",
  interaction: "none", isText: true, textContent: text, textColor: "#ffffff", textFontSize: 18,
  blendMode: "normal", parallaxSpeed: 1, hasPhysics: false,
});

function freshProject(graph: TransferGraph): Project {
  const tree: DialogueTree = {
    id: uid(), name: graph.name, startNodeId: graph.start,
    nodes: graph.passages.map(p => ({ id: p.id, speaker: p.speaker, text: p.text,
      choices: p.links.map(l => ({ id: l.id, text: l.text, nextNodeId: l.target })) })),
  };
  const opener = object("Start story", "Start story");
  opener.interaction = "dialogue"; opener.dialogueTreeId = tree.id;
  const sceneId = uid();
  return {
    id: uid(), name: graph.name, scenes: [{ id: sceneId, name: graph.name, width: 640, height: 576, backgroundColor: "#161922", objects: [opener] }],
    currentSceneId: sceneId, currentUiMenuId: null, uiMenus: [], assets: [], dialogueTrees: [tree],
    inventoryItems: [], craftingRecipes: [], quests: [], maps: [], gameFlags: [],
    globalSettings: { stageWidth: 640, stageHeight: 576, useDayNightCycle: false, enableNeeds: false, enableTTRPGStats: false, snapToGrid: false, gridSize: 8, showGhostOutlines: false },
  };
}

function overlayGraph(original: Project, before: TransferGraph, after: TransferGraph, warnings: string[]): Project {
  const project = clone(original);
  project.name = after.name;
  const old = new Map(before.passages.map(p => [p.id, p]));
  const destinations = new Map(before.passages.map(p => [p.id, p]));
  for (const p of after.passages) {
    const prior = old.get(p.id);
    if (prior?.treeId && prior.nodeId) {
      const node = project.dialogueTrees.find(t => t.id === prior.treeId)?.nodes.find(n => n.id === prior.nodeId);
      if (!node) continue;
      node.text = p.text; node.speaker = p.speaker;
      node.choices = p.links.map((l, i) => {
        const existing = node.choices.find(c => c.id === l.id) || node.choices[i];
        const target = l.target ? destinations.get(l.target) : undefined;
        // Cross-conversation links are kept in a separate imported tree below.
        if (target?.treeId && target.treeId !== prior.treeId) warnings.push(`Cross-conversation link in ${p.name} needs reconnecting in Cavebot.`);
        const result = { ...existing, id: existing?.id || uid(), text: l.text, nextNodeId: existing?.nextNodeId || null };
        const previousLink = prior.links.find(x => x.id === l.id) || prior.links[i];
        if (previousLink?.target === l.target) return result;
        result.nextNodeId = target?.treeId === prior.treeId ? target.nodeId! : null;
        if (target?.sceneId) result.changeSceneId = target.sceneId;
        else delete result.changeSceneId;
        return result;
      });
    } else if (prior?.sceneId) {
      const scene = project.scenes.find(s => s.id === prior.sceneId);
      if (!scene) continue;
      // Titles are kept in the passage body separately from the stable passage identifier.
      scene.name = p.name;
      if (p.text !== prior.text) {
        scene.objects = scene.objects.filter(o => !o.isText || o.interaction !== "none");
        if (p.text) scene.objects.push(object("Imported scene text", p.text));
      }
      p.links.forEach((l, i) => {
        const priorLink = prior.links.find(x => x.id === l.id) || prior.links[i];
        const target = l.target ? destinations.get(l.target) : undefined;
        const obj = scene.objects.find(o => o.id === priorLink?.id);
        if (obj && target) {
          obj.name = l.text;
          if (target.sceneId) { obj.interaction = "scene_change"; obj.interactionData = target.sceneId; obj.dialogueTreeId = undefined; }
          else if (target.treeId) { obj.interaction = "dialogue"; obj.dialogueTreeId = target.treeId; }
        }
      });
    } else if (prior) {
      // One-off dialogue text is linked to its object via the exported passage id.
      project.scenes.forEach(s => s.objects.forEach(o => [o, ...(o.clickResponses || [])].forEach((r, i) => {
        if (`Message ${s.id} ${o.id} ${i}` === prior.id) r.interactionData = p.text;
      })));
    }
  }
  const additions = after.passages.filter(p => !old.has(p.id));
  if (additions.length) {
    project.dialogueTrees.push(freshProject(after).dialogueTrees[0]);
    warnings.push("New passages were preserved in an additional conversation containing the imported graph; connect it to your canvas as needed.");
  }
  if (before.passages.some(p => !after.passages.some(n => n.id === p.id))) warnings.push("Passages deleted in the other editor remain in the recovery project. Remove them here after reviewing references.");
  return project;
}

export function parseLinks(content: string): { text: string; links: TransferLink[] } {
  const links: TransferLink[] = [];
  const text = content.replace(/\[\[([^\]\n]+)\]\]/g, (_all, inside: string) => {
    let label = inside, target = inside;
    if (inside.includes("->")) [label, target] = inside.split(/->(.*)/s);
    else if (inside.includes("<-")) [target, label] = inside.split(/<-(.*)/s);
    else if (inside.includes("|")) [label, target] = inside.split(/\|(.*)/s);
    links.push({ id: uid(), text: label.trim(), target: target.trim() || null });
    return "";
  }).trim();
  return { text, links };
}

export function parseTwine(source: string, html = false) {
  let name = "Imported Twine Story", start = "", meta: any = null;
  let entries: Array<{ id: string; content: string; tags: string; pid?: string }> = [];
  if (html) {
    const doc = new DOMParser().parseFromString(source, "text/html");
    const story = doc.querySelector("tw-storydata");
    if (!story) throw new Error("This HTML has no Twine 2 story data. Use Publish to File in Twine.");
    name = story.getAttribute("name") || name;
    const startPid = story.getAttribute("startnode");
    entries = Array.from(story.querySelectorAll("tw-passagedata")).map(p => ({ id: p.getAttribute("name") || "", content: p.textContent || "", tags: p.getAttribute("tags") || "", pid: p.getAttribute("pid") || "" }));
    start = entries.find(e => e.pid === startPid)?.id || "";
  } else {
    entries = source.replace(/\r\n?/g, "\n").split(/^::[ \t]+/m).slice(1).map(chunk => {
      const newline = chunk.indexOf("\n");
      const header = newline < 0 ? chunk : chunk.slice(0, newline);
      const id = header.replace(/\s*\[[^\]]*\]\s*(?=\{|$)/, "").replace(/\s*\{.*\}\s*$/, "").trim();
      return { id, tags: header.match(/\[([^\]]*)\]/)?.[1] || "", content: newline < 0 ? "" : chunk.slice(newline + 1).trimEnd() };
    });
    name = entries.find(e => e.id === "StoryTitle")?.content.trim() || name;
    const data = entries.find(e => e.id === "StoryData");
    if (data) { try { start = JSON.parse(data.content).start || ""; } catch { throw new Error("Twine StoryData is not valid JSON."); } }
  }
  const metadata = entries.find(e => e.id === META && e.tags.split(/\s+/).includes("cavebot-transfer"));
  if (metadata) { try { meta = JSON.parse(metadata.content); } catch { throw new Error("Cavebot transfer data is damaged. Import stopped to protect the recovery project."); } }
  const reserved = new Set(["StoryTitle", "StoryData", "Story Stylesheet", "Story JavaScript"]);
  const playable = entries.filter(e => !reserved.has(e.id) && e !== metadata && !e.tags.split(/\s+/).includes("cavebot-end") && !/(?:^|\s)(script|stylesheet)(?:\s|$)/.test(e.tags));
  if (!playable.length) throw new Error("No playable passages found in this Twine file.");
  if (new Set(playable.map(p => p.id)).size !== playable.length) throw new Error("Duplicate passage names found. Give every passage a unique name in Twine.");
  const passages = playable.map(e => {
    const previous = meta?.graph?.passages?.find((p: TransferPassage) => p.id === e.id);
    let content = e.content;
    const title = content.match(/^<!-- Cavebot title: ([\s\S]*?) -->\n?/);
    if (title) content = content.slice(title[0].length);
    const speakerMatch = content.match(/^Speaker: ([^\n]*)\n\n/);
    if (speakerMatch) content = content.slice(speakerMatch[0].length);
    const parsed = parseLinks(content);
    parsed.links.forEach((l, i) => { const prior = previous?.links?.find((x: TransferLink) => x.text === l.text) || previous?.links?.[i]; if (prior) l.id = prior.id; });
    return { id: e.id, name: title ? title[1] : previous?.name || e.id, speaker: speakerMatch?.[1] || "", ...parsed };
  });
  const warnings = ["Twine macros, JavaScript, CSS, variables, and conditional links are kept as source text only; they are not executed in Cavebot."];
  const ids = new Set(passages.map(p => p.id));
  passages.forEach(p => p.links.forEach(l => { if (meta && l.target === "Cavebot End") l.target = null; }));
  passages.forEach(p => p.links.forEach(l => { if (l.target && !ids.has(l.target)) { warnings.push(`Missing passage: ${l.target} (from ${p.id}).`); l.target = null; } }));
  const graph: TransferGraph = { name, start: ids.has(start) ? start : passages[0].id, passages };
  return { graph, meta, warnings };
}

export function importTwine(source: string, html = false): TransferResult {
  const { graph, meta, warnings } = parseTwine(source, html);
  const project = meta?.format === "cavebot-transfer-v1" && meta.project && meta.graph
    ? overlayGraph(meta.project, meta.graph, graph, warnings) : freshProject(graph);
  // Archive original source so format-specific code can always be recovered.
  if (!meta) (project as any).twineSource = { source, html };
  return { project, warnings, summary: `${graph.passages.length} Twine passages and ${graph.passages.reduce((n, p) => n + p.links.length, 0)} links ready to open.` };
}

export function exportTwine(project: Project): string {
  const graph = projectToGraph(project);
  const meta = { format: "cavebot-transfer-v1", project, graph };
  // A regular tagged passage survives Twine's own import and Publish to File cycle.
  const passages = graph.passages.map((p, i) => {
    const safeText = (s: string) => s.replace(/\]\]/g, "] ]").replace(/\[\[/g, "[ [");
    const body = `<!-- Cavebot title: ${p.name.replace(/-->/g, "")} -->\n${p.speaker ? `Speaker: ${p.speaker}\n\n` : ""}${p.text}\n\n${p.links.map(l => `[[${safeText(l.text).replace(/[|]/g, "/")}->${l.target || "Cavebot End"}]]`).join("\n")}`;
    return `<tw-passagedata pid="${i + 1}" name="${escape(p.id)}" tags="" position="${(i % 5) * 220},${Math.floor(i / 5) * 160}" size="180,120">${escape(body)}</tw-passagedata>`;
  }).join("\n");
  const start = graph.passages.findIndex(p => p.id === graph.start) + 1;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(project.name)}</title></head><body><p>Import this file into Twine, then use Play or Publish to File. It contains an editable narrative edition and Cavebot recovery data.</p><tw-storydata name="${escape(project.name)}" startnode="${start}" creator="Cavebot" creator-version="1" ifid="${uid().toUpperCase()}" format="Harlowe" format-version="3.3.9" zoom="1" hidden>${passages}<tw-passagedata pid="${graph.passages.length + 1}" name="${META}" tags="cavebot-transfer" position="0,-200" size="180,120">${escape(JSON.stringify(meta))}</tw-passagedata><tw-passagedata pid="${graph.passages.length + 2}" name="Cavebot End" tags="cavebot-end" position="220,-200" size="180,120">The end.</tw-passagedata></tw-storydata></body></html>`;
}

export type TransferFiles = Record<string, Uint8Array>;
export function unpackTransfer(bytes: Uint8Array): TransferFiles {
  if (bytes.length > 256 * 1024 * 1024) throw new Error("Transfer ZIP exceeds 256 MB. Choose a smaller project.");
  let total = 0;
  const files = unzipSync(bytes, { filter: file => {
    total += file.originalSize;
    if (total > 512 * 1024 * 1024 || file.originalSize > 128 * 1024 * 1024) throw new Error("Transfer expands beyond the 512 MB limit.");
    if (file.name.split(/[\\/]/).some(p => p === "..") || /^(?:\/|[a-z]:)/i.test(file.name)) throw new Error("Unsafe path in transfer ZIP.");
    return !file.name.endsWith("/") && !file.name.includes("__MACOSX/");
  } });
  const roots = Object.keys(files).filter(p => /\.gbsproj$/i.test(p));
  if (roots.length !== 1) throw new Error("Choose a ZIP containing exactly one GB Studio project folder and its .gbsproj file.");
  const prefix = roots[0].slice(0, roots[0].lastIndexOf("/") + 1);
  return Object.fromEntries(Object.entries(files).filter(([p]) => p.startsWith(prefix)).map(([p, b]) => [p.slice(prefix.length), b]));
}

const event = (command: string, args: object, children?: object) => ({ id: uid(), command, args, ...(children ? { children } : {}) });
const sceneSwitch = (sceneId: string) => event("EVENT_SWITCH_SCENE", { sceneId, x: { type: "number", value: 9 }, y: { type: "number", value: 9 }, direction: "down", fadeSpeed: "2" });

export async function exportGBStudio(project: Project) {
  const graph = projectToGraph(project);
  const tooMany = graph.passages.find(p => p.links.length > 8);
  if (tooMany) throw new Error(`${tooMany.name} has ${tooMany.links.length} choices. This GB Studio bridge supports up to eight choices per passage; split it into more passages first.`);
  const template = (await import("./gbStudioTemplate.json")).default;
  const files: TransferFiles = Object.fromEntries(Object.entries(template).map(([p, b]) => [p, Uint8Array.from(atob(b as string), c => c.charCodeAt(0))]));
  const ids = new Map(graph.passages.map(p => [p.id, uid()]));
  const put = (path: string, value: unknown) => { files[path] = strToU8(JSON.stringify(value, null, 2)); };
  const header = JSON.parse(strFromU8(files["project.gbsproj"])); header.name = project.name; header.notes = "Cavebot narrative transfer. See TRANSFER-README.txt."; put("project.gbsproj", header);
  const settings = JSON.parse(strFromU8(files["project/settings.gbsres"])); settings.startSceneId = ids.get(graph.start); put("project/settings.gbsres", settings);
  const mapping: Record<string, string> = {};
  graph.passages.forEach((p, i) => {
    const id = ids.get(p.id)!; mapping[id] = p.id;
    const script: any[] = [event("EVENT_ACTOR_HIDE", { actorId: "player" })];
    if (p.text || p.speaker) script.push(event("EVENT_TEXT", { text: `${p.speaker ? p.speaker + ":\n" : ""}${p.text}` }));
    if (p.links.length) {
      if (p.links.length === 1) {
        script.push(event("EVENT_TEXT", { text: p.links[0].text, __label: "Transfer choice" }));
        if (p.links[0].target) script.push(sceneSwitch(ids.get(p.links[0].target)!));
      } else {
        const args: any = { variable: "0", items: p.links.length, layout: "dialogue", cancelOnB: false, cancelOnLastOption: false };
        const switchArgs: any = { variable: "0", choices: p.links.length, __disableElse: true };
        const children: any = {};
        p.links.forEach((l, n) => { args[`option${n + 1}`] = l.text; switchArgs[`value${n}`] = { type: "number", value: n + 1 }; children[`true${n}`] = l.target ? [sceneSwitch(ids.get(l.target)!)] : []; });
        script.push(event("EVENT_MENU", args), event("EVENT_SWITCH", switchArgs, children));
      }
    }
    put(`project/scenes/transfer_${i + 1}/scene.gbsres`, { _resourceType: "scene", id, _index: i, name: p.name, symbol: `scene_transfer_${i + 1}`, type: "TOPDOWN", x: (i % 5) * 240 + 60, y: Math.floor(i / 5) * 210 + 60,
      width: 20, height: 18, backgroundId: "1e5f9d6a-bdbc-43e6-8c34-22f5bb5dea05", tilesetId: "", colorModeOverride: "none", paletteIds: [], spritePaletteIds: [], autoFadeSpeed: 1,
      script, playerHit1Script: [], playerHit2Script: [], playerHit3Script: [], collisions: "" });
  });
  const backup = await createProjectPackage(project);
  files["cavebot/recovery.zip"] = backup.bytes;
  files["GB-STUDIO-LICENSE.txt"] = strToU8(gbLicense);
  put("cavebot/transfer.json", { format: "cavebot-transfer-v1", graph, mapping });
  files["TRANSFER-README.txt"] = strToU8(`Open project.gbsproj in GB Studio 4.3.2 after extracting this entire ZIP.\n\n${TRANSFER_LIMITS.join("\n\n")}\n\nTo return: ZIP the entire folder again, including cavebot/, then import it in Cavebot's Transfer panel.\nGB Studio template assets: Copyright Chris Maltby, MIT license. See GB-STUDIO-LICENSE.txt.\n`);
  return zipSync(files, { level: 6 });
}

export async function importGBStudio(files: TransferFiles): Promise<TransferResult> {
  const projectPath = Object.keys(files).find(p => /\.gbsproj$/i.test(p));
  if (!projectPath) throw new Error("No .gbsproj file found. Select the whole project folder.");
  const read = (p: string) => JSON.parse(strFromU8(files[p]));
  const header = read(projectPath);
  const resources = Object.entries(files).filter(([p]) => /\.gbsres$/i.test(p)).map(([path, bytes]) => ({ path, data: JSON.parse(strFromU8(bytes)) }));
  const scenes: any[] = header.scenes || resources.filter(r => r.data._resourceType === "scene").map(r => ({ ...r.data,
    actors: resources.filter(a => a.path.startsWith(r.path.slice(0, r.path.lastIndexOf("/") + 1) + "actors/")).map(a => a.data),
    triggers: resources.filter(a => a.path.startsWith(r.path.slice(0, r.path.lastIndexOf("/") + 1) + "triggers/")).map(a => a.data),
  }));
  if (!scenes.length) throw new Error("No GB Studio scenes found. The .gbsproj file alone does not contain 4.3 scenes; select or ZIP the entire folder.");
  const warnings = ["Only plain dialogue and direct scene switches become Cavebot interactions. GB scripts, collisions, variables, actors' movement, and conditional branches need manual adaptation. Your GB Studio source folder is unchanged."];
  const metadata = files["cavebot/transfer.json"] ? read("cavebot/transfer.json") : null;
  const mapping: Record<string, string> = metadata?.mapping || Object.fromEntries(scenes.map(s => [s.id, s.id]));
  const passages: TransferPassage[] = scenes.map(s => {
    const texts = (s.script || []).filter((e: any) => e.command === "EVENT_TEXT" && e.args?.__label !== "Transfer choice");
    const text = texts.map((e: any) => Array.isArray(e.args.text) ? e.args.text.join("\n\n") : e.args.text || "").join("\n\n");
    const menu = (s.script || []).find((e: any) => e.command === "EVENT_MENU");
    const branch = (s.script || []).find((e: any) => e.command === "EVENT_SWITCH");
    const original = metadata?.graph?.passages?.find((p: TransferPassage) => p.id === mapping[s.id]);
    let links: TransferLink[] = [];
    if (menu && branch && menu.args.variable === branch.args.variable) {
      links = Array.from({ length: Math.min(8, Number(menu.args.items) || 0) }, (_, i) => {
        const dest = branch.children?.[`true${i}`]?.find((e: any) => e.command === "EVENT_SWITCH_SCENE")?.args.sceneId;
        return { id: original?.links[i]?.id || uid(), text: menu.args[`option${i + 1}`] || `Choice ${i + 1}`, target: mapping[dest] || null };
      });
    } else {
      links = (s.script || []).filter((e: any) => e.command === "EVENT_SWITCH_SCENE").map((e: any, i: number) => ({
        id: original?.links[i]?.id || uid(), text: (s.script || []).find((a: any) => a.args?.__label === "Transfer choice")?.args.text || "Continue", target: mapping[e.args.sceneId] || null,
      }));
      const ending = (s.script || []).find((e: any) => e.args?.__label === "Transfer choice");
      if (!links.length && ending) links.push({ id: original?.links[0]?.id || uid(), text: ending.args.text, target: null });
    }
    const prefix = original?.speaker ? original.speaker + ":\n" : "";
    return { id: mapping[s.id] || s.id, name: s.name || "Scene", text: prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text, speaker: original?.speaker || "", links };
  });
  const settings = resources.find(r => r.data._resourceType === "settings")?.data || header.settings || {};
  const graph: TransferGraph = { name: header.name || "GB Studio Story", start: mapping[settings.startSceneId] || passages[0].id, passages };
  if (metadata?.format === "cavebot-transfer-v1" && files["cavebot/recovery.zip"]) {
    const original = await readProjectPackage(files["cavebot/recovery.zip"]);
    return { project: overlayGraph(original, metadata.graph, graph, warnings), warnings, summary: `Recovered ${original.name} and applied edits from ${scenes.length} GB Studio scenes.` };
  }
  const project = freshProject(graph);
  project.dialogueTrees = [];
  project.scenes = scenes.map((s, index) => {
    const objects: SceneObject[] = [];
    const entry = object("Scene dialogue", "Read scene dialogue"); entry.interaction = "dialogue";
    // Every scene opens its own portion of the imported conversation.
    const passage = passages[index];
    const tree: DialogueTree = { id: uid(), name: s.name || `Scene ${index + 1}`, startNodeId: s.id, nodes: [{ id: s.id, speaker: "", text: passage.text, choices: passage.links.map(l => ({ id: l.id, text: l.text, nextNodeId: null, changeSceneId: l.target || undefined })) }] };
    project.dialogueTrees.push(tree); entry.dialogueTreeId = tree.id; objects.push(entry);
    for (const actor of [...(s.actors || []), ...(s.triggers || [])]) {
      const text = (actor.script || []).filter((e: any) => e.command === "EVENT_TEXT").map((e: any) => Array.isArray(e.args.text) ? e.args.text.join("\n\n") : e.args.text).join("\n\n");
      const destination = (actor.script || []).find((e: any) => e.command === "EVENT_SWITCH_SCENE")?.args.sceneId;
      if (!text && !destination) continue;
      const obj = object(actor.name || "Interaction", actor.name || "Interact", objects.length);
      obj.x = Math.max(0, Number(actor.x) * 8 || 0); obj.y = Math.max(0, Number(actor.y) * 8 || 0); obj.width = Math.max(16, (actor.width || 2) * 8); obj.height = Math.max(16, (actor.height || 2) * 8);
      obj.interaction = destination ? "scene_change" : "dialogue"; obj.interactionData = destination || text; objects.push(obj);
      if (destination && text) warnings.push(`${actor.name || "Interaction"}: dialogue before scene change needs reconnecting.`);
    }
    const bg = resources.find(r => r.data._resourceType === "background" && r.data.id === s.backgroundId)?.data || header.backgrounds?.find((b: any) => b.id === s.backgroundId);
    const bgPath = bg ? `assets/backgrounds/${bg.filename}` : "";
    if (bg && files[bgPath]) {
      const bytes = files[bgPath]; let binary = ""; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      const assetId = uid(); project.assets.push({ id: assetId, name: bg.filename, src: `data:image/png;base64,${btoa(binary)}`, type: "image", width: bg.imageWidth || s.width * 8, height: bg.imageHeight || s.height * 8, category: "GB Studio" } as any);
      objects.unshift({ ...object("Background", ""), isText: false, _assetId: assetId, src: "", x: 0, y: 0, width: s.width * 8, height: s.height * 8, zIndex: 0, locked: true });
    }
    return { id: s.id, name: s.name || `Scene ${index + 1}`, width: (s.width || 20) * 8, height: (s.height || 18) * 8, backgroundColor: "#161922", objects };
  });
  project.currentSceneId = scenes.some(s => s.id === settings.startSceneId) ? settings.startSceneId : scenes[0].id;
  project.globalSettings.stageWidth = project.scenes[0].width; project.globalSettings.stageHeight = project.scenes[0].height;
  return { project, warnings, summary: `${scenes.length} GB Studio scenes, ${project.assets.length} backgrounds, and plain dialogue ready to open.` };
}
