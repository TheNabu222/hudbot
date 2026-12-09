<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/1f2d18c0-fd27-48d6-a8ea-aac47e69d475

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Transfer games between Cavebot, Twine, and GB Studio

Open **Export → Transfer · Twine / GB Studio** (also in the backup menu).

- **Twine:** Export the story HTML, import it into Twine, then edit or play it. Publish to File in Twine and import that HTML back into the transfer panel. External Twee files also import.
- **GB Studio 4.3.2:** Export a ZIP, extract the entire folder, and open `project.gbsproj`. After editing, ZIP the entire folder, including `cavebot/`, and bring it back. Native GB Studio folders and project ZIPs can also be imported. A 4.3 `.gbsproj` file alone has no scenes or assets.
- Review the import summary and warnings, then choose **Open transferred game**. Undo restores the previous canvas.

This bridge converts scenes, dialogue, choices, and scene links into an editable **narrative edition**. GB Studio output uses the bundled blank 160 × 144 background and supports up to eight choices per passage. Graphics, sprites, music, custom scripts, conditions, HUDs, inventory, quests, and physics need adaptation in the destination engine. GB imports include available PNG backgrounds and plain actor/trigger dialogue or direct scene switches; conditional branches are not flattened into unconditional actions.

Cavebot exports retain recovery data: the tagged **Cavebot Transfer Data** passage in Twine and the **cavebot/** folder in GB Studio. Keep these when returning. Supported text and existing dialogue-link edits are applied to the recovery project. New passages are preserved in an additional conversation; deleted passages remain in the recovery project for reference review. Imported Twine macro/script source is archived as `twineSource` and is not executed here. Recovery keeps original assets, including web links, rather than converting them into Game Boy artwork. Keep your original native editor project as well.

Run `npm run smoke:transfer` to verify native-format fixtures, both recovery round trips, edits in the other editor, Unicode/escaping, missing files, and conversion limits.

The starter assets in `utils/gbStudioTemplate.json` come from [GB Studio v4.3.2](https://github.com/chrismaltby/gb-studio/tree/v4.3.2/appData/templates/blank), copyright Chris Maltby, under the [MIT license](utils/GB-STUDIO-LICENSE.txt). The license is also included in exported GB Studio ZIPs.
