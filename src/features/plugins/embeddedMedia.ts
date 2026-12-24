/**
 * embeddedMedia.ts — post-conversion step that moves base64 `data:image/...`
 * URIs out of a converted Markdown file into the configured media folder and
 * links them back (setting `conversion.extractEmbeddedMedia`).
 *
 * markitdown only keeps images when run with `keep_data_uris=True`; the
 * result is a Markdown file with every image inlined as base64. This module
 * writes each distinct image once and rewrites both `![alt](data:...)` and
 * `<img src="data:...">` to a relative link, so the file stays small and
 * diffable and the images open like any pasted image.
 */

import * as fs from "fs";
import * as path from "path";

export type MediaPathBase =
  "sameNameFolder" | "relativeToDocument" | "workspaceFolder";

export interface ExtractedMediaFile {
  fileName: string;
  data: Buffer;
}

export interface ExtractOptions {
  /** File-name stem; images are named `<stem>-<n>.<ext>`. */
  fileStem: string;
  /** Relative folder prefix for links, from the Markdown file (e.g. `./report`). */
  linkPrefix: string;
  /** True when a file of that name already exists in the media folder. */
  isTaken: (fileName: string) => boolean;
}

const MIME_EXTENSIONS: Record<string, string> = {
  jpeg: "jpg",
  pjpeg: "jpg",
  "svg+xml": "svg",
  tiff: "tif",
  "x-emf": "emf",
  emf: "emf",
  "x-wmf": "wmf",
  wmf: "wmf",
  "x-icon": "ico",
  "vnd.microsoft.icon": "ico",
};

/** `![alt](data:image/x;base64,...)` — group 1 alt, 2 subtype, 3 payload. */
const MARKDOWN_IMAGE =
  /!\[([^\]]*)\]\(data:image\/([A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)\)/g;
/** `src="data:image/x;base64,..."` — group 1 quote, 2 subtype, 3 payload. */
const HTML_IMAGE_SRC =
  /src=(["'])data:image\/([A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)\1/g;

function extensionFor(subtype: string): string {
  const lower = subtype.toLowerCase();
  return MIME_EXTENSIONS[lower] ?? lower.replace(/[^a-z0-9]/g, "");
}

function encodeLink(prefix: string, fileName: string): string {
  return `${prefix}/${fileName}`
    .split("/")
    .map((seg) => (seg === "." || seg === ".." ? seg : encodeURIComponent(seg)))
    .join("/");
}

/**
 * Pure: returns the rewritten Markdown and the image files to write. Identical
 * payloads share one file; names already taken are skipped, never overwritten.
 */
export function extractEmbeddedMedia(
  markdown: string,
  options: ExtractOptions,
): { markdown: string; files: ExtractedMediaFile[] } {
  const files: ExtractedMediaFile[] = [];
  const byPayload = new Map<string, string>();
  const used = new Set<string>();
  let counter = 0;

  const linkFor = (subtype: string, payload: string): string => {
    const key = `${subtype}:${payload.replace(/\s/g, "")}`;
    let fileName = byPayload.get(key);
    if (!fileName) {
      const ext = extensionFor(subtype);
      do {
        counter += 1;
        fileName = `${options.fileStem}-${counter}.${ext}`;
      } while (used.has(fileName) || options.isTaken(fileName));
      used.add(fileName);
      byPayload.set(key, fileName);
      files.push({ fileName, data: Buffer.from(payload, "base64") });
    }
    return encodeLink(options.linkPrefix, fileName);
  };

  const rewritten = markdown
    .replace(
      MARKDOWN_IMAGE,
      (_m, alt: string, subtype: string, payload: string) =>
        `![${alt}](${linkFor(subtype, payload)})`,
    )
    .replace(
      HTML_IMAGE_SRC,
      (_m, quote: string, subtype: string, payload: string) =>
        `src=${quote}${linkFor(subtype, payload)}${quote}`,
    );

  return { markdown: rewritten, files };
}

/**
 * The folder a converted file's images go to — same rules as pasted images
 * (`mediaPathBase` + `mediaPath`). Outside a workspace, `workspaceFolder`
 * falls back to the subfolder next to the file.
 */
export function resolveConversionMediaFolder(
  markdownPath: string,
  workspaceFolder: string | null,
  mediaPathBase: MediaPathBase,
  mediaPath: string,
): string {
  const docDir = path.dirname(markdownPath);
  if (mediaPathBase === "sameNameFolder") {
    return path.join(
      docDir,
      path.basename(markdownPath, path.extname(markdownPath)),
    );
  }
  const subfolder = mediaPath.trim() || "media";
  if (mediaPathBase === "workspaceFolder" && workspaceFolder) {
    return path.join(workspaceFolder, subfolder);
  }
  return path.join(docDir, subfolder);
}

/**
 * Extracts the embedded images of the Markdown file at `markdownPath` into
 * `mediaFolder` and rewrites the file in place. Returns the number of image
 * files written; the folder is only created when there is something to write.
 */
export async function extractEmbeddedMediaToFolder(
  markdownPath: string,
  mediaFolder: string,
): Promise<number> {
  const source = await fs.promises.readFile(markdownPath, "utf8");
  let relative = path
    .relative(path.dirname(markdownPath), mediaFolder)
    .replace(/\\/g, "/");
  if (!relative.startsWith("../") && !path.isAbsolute(relative)) {
    relative = relative ? `./${relative}` : ".";
  }
  const { markdown, files } = extractEmbeddedMedia(source, {
    fileStem: path.basename(markdownPath, path.extname(markdownPath)),
    linkPrefix: relative,
    isTaken: (name) => fs.existsSync(path.join(mediaFolder, name)),
  });
  if (files.length === 0) return 0;

  await fs.promises.mkdir(mediaFolder, { recursive: true });
  for (const file of files) {
    await fs.promises.writeFile(
      path.join(mediaFolder, file.fileName),
      file.data,
      {
        flag: "wx",
      },
    );
  }
  await fs.promises.writeFile(markdownPath, markdown, "utf8");
  return files.length;
}
