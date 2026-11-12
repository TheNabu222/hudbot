import { strFromU8, strToU8, unzip, zip } from "fflate";
import type { Project } from "../types";

const FORMAT = "cavebot-project";
const MAX_PACKAGE_BYTES = 512 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;
const extensions: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
  "image/svg+xml": "svg", "image/avif": "avif", "audio/mpeg": "mp3", "audio/wav": "wav",
  "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "video/mp4": "mp4",
  "video/webm": "webm", "text/javascript": "js", "application/javascript": "js",
  "text/plain": "txt", "application/pdf": "pdf", "text/css": "css", "text/html": "html",
};

type Manifest = {
  format: string;
  version: number;
  project: string;
  files: Array<{ path: string; mimeType: string; encoding: "base64" | "url"; source: string }>;
};

const decodeSource = (source: string) => {
  const comma = source.indexOf(",");
  if (comma < 0) throw new Error("An embedded asset has no data separator.");
  const header = source.slice(5, comma);
  const mimeType = header.split(";")[0] || "application/octet-stream";
  const encoding = /;base64(?:;|$)/i.test(header) ? "base64" as const : "url" as const;
  const payload = source.slice(comma + 1);
  try {
    const bytes = encoding === "base64"
      ? Uint8Array.from(atob(payload.replace(/\s/g, "")), c => c.charCodeAt(0))
      : strToU8(decodeURIComponent(payload));
    return { bytes, mimeType, encoding, header };
  } catch {
    throw new Error(`An embedded ${mimeType} asset could not be decoded. Export stopped; the project was not changed.`);
  }
};

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 32768) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 32768));
  }
  return btoa(binary);
};

const transform = <T>(value: T, convert: (text: string, path: string) => string, path = ""): T => {
  if (typeof value === "string") return convert(value, path) as T;
  if (Array.isArray(value)) return value.map((child, index) => transform(child, convert, `${path}.${index}`)) as T;
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, transform(child, convert, `${path}.${key}`)]),
  ) as T;
  return value;
};

/** Keeps every field and every library asset. Never infers a URL from a filename. */
export const createProjectPackage = async (
  source: Project,
  renderGame?: (project: Project) => string,
) => {
  const files: Record<string, Uint8Array> = Object.create(null);
  const manifest: Manifest = { format: FORMAT, version: 1, project: "project.json", files: [] };
  const replacements = new Map<string, string>();
  const linkedSources = new Set<string>();
  let embeddedOccurrences = 0;
  const project = transform(source, (text, location) => {
    if (/^(blob:|filesystem:)/i.test(text)) {
      throw new Error(`Temporary asset at ${location} cannot be saved as a file. Reimport its original file, then export again.`);
    }
    if (!text.startsWith("data:")) {
      if (/^https?:/i.test(text)) linkedSources.add(text);
      return text;
    }
    embeddedOccurrences++;
    const existing = replacements.get(text);
    if (existing) return existing;
    const decoded = decodeSource(text);
    const path = `assets/asset-${String(manifest.files.length + 1).padStart(4, "0")}.${extensions[decoded.mimeType] || "bin"}`;
    files[path] = decoded.bytes;
    manifest.files.push({ path, mimeType: decoded.mimeType, encoding: decoded.encoding, source: decoded.header });
    replacements.set(text, path);
    return path;
  });
  files["project.json"] = strToU8(JSON.stringify(project, null, 2));
  files["manifest.json"] = strToU8(JSON.stringify(manifest, null, 2));
  if (renderGame) files["index.html"] = strToU8(renderGame(project));
  files["README.txt"] = strToU8([
    `${source.name} - Cavebot project + files`, "",
    "Open this ZIP in Cavebot using Backup / Restore > Upload File to keep editing.",
    "Unzip to edit project.json or the files in assets/. Keep their relative paths together.",
    renderGame ? "index.html is the playable game. Upload index.html and assets/ together to your web host." : "",
    "The JSON contains file paths instead of embedded asset data.",
    `${linkedSources.size} existing web link(s) remain linked and require their original host.`,
    "No repository URLs were guessed and no library assets were removed.",
  ].filter(Boolean).join("\n"));
  const totalBytes = Object.values(files).reduce((total, bytes) => total + bytes.length, 0);
  if (totalBytes > MAX_PACKAGE_BYTES - 1024 * 1024) {
    throw new Error("This project needs a package larger than 512 MB. Export stopped so you do not receive a package that cannot be reopened.");
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    // Stored media avoids wasting CPU recompressing PNG/GIF/audio. fflate retains ZIP CRCs.
    zip(files, { level: 0 }, (error, result) => error ? reject(error) : resolve(result));
  });
  return { bytes, project, manifest, assetFiles: manifest.files.length, embeddedOccurrences, linkedSources: linkedSources.size };
};

/** Restores payloads for the existing editor/storage model; legacy JSON remains supported. */
export const readProjectPackage = async (bytes: Uint8Array): Promise<Project> => {
  if (bytes.length > MAX_PACKAGE_BYTES) throw new Error("This project package exceeds 512 MB.");
  let total = 0;
  let rejectedEntry = false;
  const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) => unzip(bytes, {
    filter: (entry) => {
      total += entry.originalSize;
      const valid = Number.isSafeInteger(total) && total <= MAX_UNPACKED_BYTES
        && !entry.name.startsWith("/") && !entry.name.includes("\\")
        && !entry.name.split("/").includes("..");
      if (!valid) rejectedEntry = true;
      return valid;
    },
  }, (error, result) => error ? reject(new Error("The ZIP could not be read. Check that the download completed.")) : resolve(result)));
  if (rejectedEntry) throw new Error("This package has unsafe paths or exceeds the unpacked size limit.");
  if (!files["manifest.json"] || !files["project.json"]) throw new Error("Choose a Cavebot project ZIP containing project.json and manifest.json.");
  const manifest = JSON.parse(strFromU8(files["manifest.json"])) as Manifest;
  if (manifest.format !== FORMAT || manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error("Unsupported Cavebot project package version.");
  const parsed = JSON.parse(strFromU8(files["project.json"]));
  if (!Array.isArray(parsed.scenes) || !Array.isArray(parsed.assets)) throw new Error("The package does not contain a valid project.");
  const replacements = new Map<string, string>();
  for (const file of manifest.files) {
    if (typeof file.path !== "string" || !/^assets\/[a-zA-Z0-9._-]+$/.test(file.path) || !files[file.path]) throw new Error(`Missing or invalid asset file: ${file.path}`);
    if (typeof file.source !== "string" || /[,\r\n]/.test(file.source) || !["base64", "url"].includes(file.encoding)) throw new Error(`Invalid asset metadata: ${file.path}`);
    if (replacements.has(file.path)) throw new Error(`Repeated asset path: ${file.path}`);
    const payload = file.encoding === "base64" ? toBase64(files[file.path]) : encodeURIComponent(strFromU8(files[file.path]));
    replacements.set(file.path, `data:${file.source},${payload}`);
  }
  return transform(parsed, (text) => replacements.get(text) || text) as Project;
};
