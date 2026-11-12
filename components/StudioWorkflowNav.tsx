import React, { useState } from "react";
import {
  Code2,
  Database,
  ChevronDown,
  Backpack,
  BookOpen,
  Download,
  ArrowLeft,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Map as MapIcon,
  MessageSquare,
  Play,
  ScrollText,
  Square,
  StopCircle,
  Users,
  Zap,
} from "lucide-react";

export type EditorMode =
  | "stage"
  | "dialogue"
  | "items"
  | "scenes"
  | "ui_maker"
  | "ui_stage"
  | "rpg_systems"
  | "map_maker"
  | "assets"
  | "code";

const testIdPart = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-");

interface StudioWorkflowNavProps {
  editorMode: EditorMode;
  rpgTab?: RpgSubtool;
  isPlaying: boolean;
  onModeChange: (mode: EditorMode) => void;
  onRpgTabChange?: (tab: RpgSubtool) => void;
  onTogglePlay: () => void;
  onExport: () => void;
  canvasLabel?: string;
  onReturnToCanvas?: () => void;
}

export type RpgSubtool = "quests" | "stats" | "characters" | "lore";

const subtools: Record<
  "collect" | "compose" | "behaviors" | "connect",
  Array<{
    mode: EditorMode;
    rpgTab?: RpgSubtool;
    label: string;
    note: string;
    icon: React.ElementType;
  }>
> = {
  collect: [
    {
      mode: "assets",
      label: "Asset Library",
      note: "files, tags & edits",
      icon: FolderOpen,
    },
  ],
  compose: [
    {
      mode: "stage",
      label: "Scene Studio",
      note: "drag, dress & arrange",
      icon: ImageIcon,
    },
    {
      mode: "scenes",
      label: "Rooms",
      note: "manage locations",
      icon: Layers,
    },
    {
      mode: "ui_maker",
      label: "Interface Studio",
      note: "menus, HUD & controls",
      icon: LayoutTemplate,
    },
    {
      mode: "ui_stage",
      label: "Screen UI",
      note: "place interface pieces",
      icon: Square,
    },
  ],
  behaviors: [
    {
      mode: "dialogue",
      label: "Conversations",
      note: "words & branches",
      icon: MessageSquare,
    },
    {
      mode: "items",
      label: "Items & Crafting",
      note: "things with purpose",
      icon: Backpack,
    },
    {
      mode: "rpg_systems",
      rpgTab: "quests",
      label: "Quests",
      note: "steps & rewards",
      icon: ScrollText,
    },
    {
      mode: "rpg_systems",
      rpgTab: "stats",
      label: "Skills & Needs",
      note: "checks & meters",
      icon: Zap,
    },
    {
      mode: "rpg_systems",
      rpgTab: "characters",
      label: "Roster",
      note: "people & groups",
      icon: Users,
    },
    {
      mode: "rpg_systems",
      rpgTab: "lore",
      label: "Almanac",
      note: "notes & journals",
      icon: BookOpen,
    },
  ],
  connect: [
    {
      mode: "map_maker",
      label: "World Map",
      note: "places & passage",
      icon: MapIcon,
    },
  ],
};

export const studioTools = [
  ...subtools.compose,
  ...subtools.collect,
  ...subtools.behaviors,
  ...subtools.connect,
  { mode: "code" as EditorMode, rpgTab: undefined, label: "Code", note: "HTML, CSS & JavaScript with game preview", icon: Code2 },
];

export const getStudioTool = (mode: EditorMode, rpgTab?: string) =>
  studioTools.find((tool) => tool.mode === mode && (!tool.rpgTab || tool.rpgTab === rpgTab))
  || studioTools.find((tool) => tool.mode === mode)!;

export const StudioWorkflowNav: React.FC<StudioWorkflowNavProps> = ({
  editorMode,
  rpgTab,
  isPlaying,
  onModeChange,
  onRpgTabChange,
  onTogglePlay,
  onExport,
  canvasLabel,
  onReturnToCanvas,
}) => {
  const activeTool = getStudioTool(editorMode, rpgTab);
  const isCanvas = editorMode === "stage" || editorMode === "ui_stage";
  const [dataOpen, setDataOpen] = useState(false);
  const dataTools = studioTools.filter(tool => !["stage", "ui_maker", "ui_stage", "code"].includes(tool.mode));
  const choose = (tool: typeof studioTools[number]) => {
    setDataOpen(false);
    if (tool.rpgTab) onRpgTabChange?.(tool.rpgTab);
    onModeChange(tool.mode);
  };
  return (
    <nav className="studio-workflow studio-unified-nav studio-scene-maker-nav" aria-label="Studio tools">
      <div className="studio-unified-nav__row">
        <div className="studio-unified-nav__tools">
          <button type="button" className={`studio-tool-link ${editorMode === "stage" && !isPlaying ? "is-active" : ""}`}
            aria-label="Scene Studio tool" aria-pressed={editorMode === "stage" && !isPlaying} data-testid="subtool-scene-studio"
            onClick={() => { setDataOpen(false); onModeChange("stage"); }}><ImageIcon size={18} /> Scene</button>
          <button type="button" className={`studio-tool-link ${["ui_maker", "ui_stage"].includes(editorMode) && !isPlaying ? "is-active" : ""}`}
            aria-label="Interface Studio tool" aria-pressed={["ui_maker", "ui_stage"].includes(editorMode) && !isPlaying}
            data-testid="subtool-interface-studio" onClick={() => { setDataOpen(false); onModeChange("ui_maker"); }}><LayoutTemplate size={18} /> Game interface</button>
          <div className="studio-data-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDataOpen(false); }}>
            <button type="button" className={`studio-tool-link ${dataTools.includes(activeTool) && !isPlaying ? "is-active" : ""}`}
              aria-expanded={dataOpen} aria-controls="studio-game-data" onClick={() => setDataOpen(open => !open)}
              onKeyDown={event => { if (event.key === "Escape") setDataOpen(false); }}><Database size={18} /> Game data <ChevronDown size={14} /></button>
            {dataOpen && <div id="studio-game-data" className="studio-data-menu__list" onKeyDown={event => { if (event.key === "Escape") { setDataOpen(false); (event.currentTarget.previousElementSibling as HTMLElement)?.focus(); } }}>
              {dataTools.map(tool => {
                const Icon = tool.icon;
                return <button type="button" key={`${tool.mode}-${tool.rpgTab || tool.label}`} aria-label={`${tool.label} tool`}
                  aria-pressed={activeTool === tool && !isPlaying} data-testid={`subtool-${testIdPart(tool.rpgTab || tool.label)}`}
                  onClick={() => choose(tool)}><Icon size={17} /><span><strong>{tool.label}</strong><small>{tool.note}</small></span></button>;
              })}
            </div>}
          </div>
          <button type="button" className={`studio-tool-link ${editorMode === "code" && !isPlaying ? "is-active" : ""}`}
            aria-label="Code tool" aria-pressed={editorMode === "code" && !isPlaying} data-testid="subtool-code"
            onClick={() => { setDataOpen(false); onModeChange("code"); }}><Code2 size={18} /> Code</button>
        </div>
        <div className="studio-unified-nav__actions">
          <button type="button" onClick={onTogglePlay}
            aria-label={isPlaying ? "Stop play test" : "Start play test"}
            data-testid={isPlaying ? "workflow-stop-test" : "workflow-play"}
            className={`studio-tool-link studio-tool-link--play ${isPlaying ? "is-active" : ""}`}>
            {isPlaying ? <StopCircle size={16} /> : <Play size={16} />}
            <span>{isPlaying ? "Stop Test" : "Play"}</span>
          </button>
          <button type="button" onClick={onExport} aria-label="Publish or export game"
            data-testid="workflow-publish" className="studio-tool-link">
            <Download size={16} /><span>Export</span>
          </button>
        </div>
      </div>
      <div className="studio-workspace-context">
        {!isCanvas && !isPlaying && onReturnToCanvas && (
          <button type="button" onClick={onReturnToCanvas} className="studio-return-canvas">
            <ArrowLeft size={14} /> Back to canvas
          </button>
        )}
        <span className="studio-workspace-context__canvas">{canvasLabel || "Canvas"}</span>
        <span aria-hidden="true">/</span>
        <span>{isPlaying ? "Play test" : activeTool.label}</span>
      </div>
    </nav>
  );
};
