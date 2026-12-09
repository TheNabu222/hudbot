import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";
import { JSDOM } from "jsdom";
import { strToU8, strFromU8, unzipSync } from "fflate";

globalThis.DOMParser = new JSDOM("").window.DOMParser;
const bundle = await esbuild.build({ entryPoints: ["utils/gameTransfer.ts"], bundle: true, platform: "node", format: "esm", write: false, loader: { ".txt": "text" } });
const transfer = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
const p = {
  id: "transfer-fixture", name: "Transfer QA • café & stars", currentSceneId: "room", currentUiMenuId: null,
  scenes: [{ id: "room", name: "The room", width: 640, height: 576, backgroundColor: "#123456", objects: [
    { id: "talk", name: "Talk to Nabu", interaction: "dialogue", dialogueTreeId: "conversation", clickResponses: [], src: "", x: 5, y: 6, width: 40, height: 40 },
    { id: "note", name: "Note", interaction: "none", isText: true, textContent: "Welcome <traveller> & friend", src: "", x: 0, y: 0, width: 40, height: 40 },
  ] }],
  assets: [{ id: "art", name: "Original.png", src: "data:image/png;base64,aGVsbG8=", type: "image" }],
  dialogueTrees: [{ id: "conversation", name: "Nabu", startNodeId: "hello", nodes: [
    { id: "hello", speaker: "Nabu", text: "Choose a path — 你好", choices: [
      { id: "again", text: "Again", nextNodeId: "hello", setGameFlag: "met-nabu" },
      { id: "leave", text: "Leave", nextNodeId: null, changeSceneId: "room" },
      { id: "end", text: "Finish", nextNodeId: null },
    ] },
  ] }], uiMenus: [], inventoryItems: [{ id: "kept", name: "Keep me" }], quests: [], craftingRecipes: [], maps: [], gameFlags: ["met-nabu"],
  globalSettings: { stageWidth: 640, stageHeight: 576, enableNeeds: false, enableTTRPGStats: false, useDayNightCycle: false, gridSize: 8, snapToGrid: false, showGhostOutlines: false },
  customFutureField: { keep: true },
};
const html = transfer.exportTwine(p);
const unchanged = transfer.importTwine(html, true);
assert.deepEqual(unchanged.project.dialogueTrees, p.dialogueTrees, "Twine round trip preserves choice flags, endings, speaker, unicode and scene links");
assert.deepEqual(unchanged.project.assets, p.assets);
assert.deepEqual(unchanged.project.customFutureField, p.customFutureField);
const doc = new DOMParser().parseFromString(html, "text/html");
const passage = doc.querySelector('tw-passagedata[name="Conversation 1 Passage 1"]');
passage.textContent = passage.textContent.replace("Choose a path — 你好", "Edited in Twine").replace("[[Again->", "[[Ask again->");
const edited = transfer.importTwine(doc.documentElement.outerHTML, true);
assert.equal(edited.project.dialogueTrees[0].nodes[0].text, "Edited in Twine");
assert.equal(edited.project.dialogueTrees[0].nodes[0].choices[0].text, "Ask again");
assert.equal(edited.project.dialogueTrees[0].nodes[0].choices[0].setGameFlag, "met-nabu");
const twee = ':: StoryTitle\nExternal fixture\n\n:: StoryData\n{"start":"Story Garden"}\n\n:: Story Garden [garden] {"position":"1,2"}\nHello! [[Forward->Next]] [[Next<-Backward]] [[Same|Next]]\n\n:: Next\n(set: $value to 1)\nThe end.';
const importedTwee = transfer.importTwine(twee);
assert.equal(importedTwee.project.dialogueTrees[0].nodes.length, 2, "Story-prefixed ordinary passages must import");
assert.deepEqual(importedTwee.project.dialogueTrees[0].nodes[0].choices.map(c => c.nextNodeId), ["Next", "Next", "Next"]);
assert.ok(importedTwee.project.dialogueTrees[0].nodes[1].text.includes("(set:"), "unsupported macros remain source text");
assert.throws(() => transfer.importTwine(":: Same\na\n:: Same\nb"), /Duplicate/);
assert.throws(() => transfer.importTwine("<html>not a story</html>", true), /no Twine/);

const bytes = await transfer.exportGBStudio(p);
const files = transfer.unpackTransfer(bytes);
assert.ok(files["project.gbsproj"] && files["project/settings.gbsres"] && files["cavebot/recovery.zip"] && files["GB-STUDIO-LICENSE.txt"]);
const returnedGB = await transfer.importGBStudio(files);
assert.deepEqual(returnedGB.project.dialogueTrees, p.dialogueTrees, "GB round trip restores original choice semantics");
assert.deepEqual(returnedGB.project.assets, p.assets, "GB recovery keeps all original artwork");
const mapping = JSON.parse(strFromU8(files["cavebot/transfer.json"]));
const nodeScenePath = Object.keys(files).find(k => k.endsWith("scene.gbsres") && mapping.mapping[JSON.parse(strFromU8(files[k])).id] === "Conversation 1 Passage 1");
const scene = JSON.parse(strFromU8(files[nodeScenePath]));
scene.script.find(e => e.command === "EVENT_TEXT").args.text = "Nabu:\nEdited in GB Studio";
scene.script.find(e => e.command === "EVENT_MENU").args.option1 = "GB choice";
files[nodeScenePath] = strToU8(JSON.stringify(scene));
const gbEdited = await transfer.importGBStudio(files);
assert.equal(gbEdited.project.dialogueTrees[0].nodes[0].text, "Edited in GB Studio");
assert.equal(gbEdited.project.dialogueTrees[0].nodes[0].choices[0].text, "GB choice");
const external = {
  "project.gbsproj": strToU8(JSON.stringify({ _resourceType: "project", name: "Native GB fixture", _version: "4.2.0" })),
  "project/scenes/a/scene.gbsres": strToU8(JSON.stringify({ _resourceType: "scene", id: "a", name: "Room A", width: 20, height: 18, script: [{ command: "EVENT_TEXT", args: { text: "Native dialogue" } }, { command: "EVENT_SWITCH_SCENE", args: { sceneId: "b" } }] })),
  "project/scenes/b/scene.gbsres": strToU8(JSON.stringify({ _resourceType: "scene", id: "b", name: "Room B", width: 20, height: 18, script: [] })),
};
const native = await transfer.importGBStudio(external);
assert.equal(native.project.scenes.length, 2);
assert.equal(native.project.dialogueTrees[0].nodes[0].choices[0].changeSceneId, "b");
assert.equal(native.project.dialogueTrees[0].nodes.length, 1, "native scene imports should not duplicate the whole graph");
await assert.rejects(transfer.importGBStudio({ "project.gbsproj": external["project.gbsproj"] }), /whole|entire/);
const tooMany = structuredClone(p); tooMany.dialogueTrees[0].nodes[0].choices = Array.from({ length: 9 }, (_, i) => ({ id: String(i), text: String(i), nextNodeId: null }));
await assert.rejects(transfer.exportGBStudio(tooMany), /eight choices/);
const artifactIndex = process.argv.indexOf("--artifacts");
if (artifactIndex >= 0) {
  const dir = process.argv[artifactIndex + 1]; fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "transfer-qa.html"), html);
  fs.writeFileSync(path.join(dir, "transfer-qa.gbstudio.zip"), bytes);
  fs.writeFileSync(path.join(dir, "external.twee"), twee);
  const root = path.join(dir, "gbstudio");
  for (const [name, data] of Object.entries(unzipSync(bytes))) { const out = path.join(root, name); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, data); }
}
console.log("transfer smoke ok: Twine + GB native export, external imports, edited return trips, recovery, and failure handling");
