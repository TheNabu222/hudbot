import assert from "node:assert/strict";
import { build } from "esbuild";

const bundled = await build({
  stdin: {
    contents: `export { buildClickActionGroups, allResponseChoices } from "./utils/pointClickActions";
      export { studioTools, getStudioTool } from "./components/StudioWorkflowNav";`,
    resolveDir: process.cwd(),
  }, bundle: true, platform: "node", format: "esm", write: false,
});
const { buildClickActionGroups, allResponseChoices, studioTools, getStudioTool } = await import(
  "data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64"),
);
const menus = [{ id: "custom-inventory", name: "Inventory", objects: [] }, { id: "notes", name: "Journal", objects: [] }];
const before = JSON.stringify(menus);
const groups = buildClickActionGroups(menus);
const choices = groups.flatMap((group) => group.choices);
assert.equal(new Set(choices.map((choice) => choice.key)).size, choices.length, "action catalog must not repeat actions across categories");
for (const choice of allResponseChoices) {
  assert.ok(choices.some((entry) => entry.updates.interaction === choice.interaction), `missing supported action: ${choice.interaction}`);
}
assert.deepEqual(choices.find((choice) => choice.key === "screen-custom-inventory").updates,
  { interaction: "open_ui", targetUiId: "custom-inventory" }, "custom Inventory must open its exact screen");
assert.equal(choices.find((choice) => choice.key === "toggle_inventory").updates.targetUiId, "", "built-in Inventory must remain distinct from a custom screen with the same name");
assert.equal(JSON.stringify(menus), before, "catalog creation must not mutate saved menus");
const required = ["stage", "ui_stage", "assets", "scenes", "ui_maker", "dialogue", "items", "rpg_systems", "map_maker"];
for (const mode of required) assert.ok(studioTools.some((tool) => tool.mode === mode), `missing workspace: ${mode}`);
for (const tab of ["quests", "stats", "characters", "lore"]) assert.equal(getStudioTool("rpg_systems", tab).rpgTab, tab);
assert.ok(buildClickActionGroups([]).flatMap((group) => group.choices).length > 0, "actions must remain available without custom screens");
console.log(`workspace smoke ok: ${studioTools.length} tools; ${choices.length} unique actions and destinations`);
