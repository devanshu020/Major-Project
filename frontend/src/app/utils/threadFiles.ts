import type { BaseMessage } from "@langchain/core/messages";
import type { AgentFile } from "@/app/lib/agentFiles";
import { extractStringFromMessageContent } from "@/app/utils/utils";

const THREAD_FILES_KEY_PREFIX = "nextrole:thread_files:";
const PENDING_THREAD_FILES_KEY = "nextrole:pending_thread_files";

const VIRTUAL_PATH_REGEX =
  /(?:\/upload\/|\/tailored_resume\/|\/interview_battlecard\/|\/research\/|\/processed\/|\/interview_coach\/|\/memory\/|\/workspace\/|\/charts\/|\/reports\/)[^\s"'()`,]+/g;

const SCOPED_DIR_PREFIXES = [
  "/tailored_resume/",
  "/interview_battlecard/",
  "/research/",
  "/interview_coach/",
];

/**
 * Extract virtual file paths referenced in a thread's messages, tool calls, and upload notes.
 */
export function extractThreadFilePaths(messages: BaseMessage[] | unknown[]): Set<string> {
  const found = new Set<string>();

  for (const m of messages ?? []) {
    if (!m || typeof m !== "object") continue;
    const msg = m as Record<string, unknown>;

    // 1. Tool call arguments
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    for (const tc of toolCalls) {
      if (!tc || typeof tc !== "object") continue;
      const args = (tc as Record<string, unknown>).args;
      if (args && typeof args === "object") {
        for (const key of ["path", "file_path", "json_path", "yaml_path", "source_path", "target_path"]) {
          const val = (args as Record<string, unknown>)[key];
          if (typeof val === "string" && val.startsWith("/")) {
            found.add(cleanVirtualPath(val));
          }
        }
      }
    }

    // 2. Message content string
    const content = (() => {
      if (typeof msg.text === "string" && msg.text) return msg.text;
      if (typeof msg.content === "string") return msg.content;
      if (Array.isArray(msg.content)) {
        return msg.content
          .map((part) => {
            if (typeof part === "string") return part;
            if (part && typeof part === "object" && "text" in part) return String((part as any).text);
            return "";
          })
          .join("\n");
      }
      return "";
    })();
    if (!content) continue;

    // Check user upload notes: "Uploaded: resume.pdf" or "Uploaded: a.pdf, b.pdf"
    const uploadMatch = content.match(/Uploaded:\s*([^\n\r]+)/g);
    if (uploadMatch) {
      for (const line of uploadMatch) {
        const filenames = line.replace(/^Uploaded:\s*/, "").split(",");
        for (const fn of filenames) {
          const trimmed = fn.trim().split("/").pop();
          if (trimmed) {
            found.add(`/upload/${trimmed}`);
          }
        }
      }
    }

    // Check all virtual paths matching standard prefixes
    VIRTUAL_PATH_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = VIRTUAL_PATH_REGEX.exec(content)) !== null) {
      found.add(cleanVirtualPath(match[0]));
    }
  }

  return found;
}

function cleanVirtualPath(path: string): string {
  return path.replace(/[.`]+$/, "").replace(/^[.`]+/, "");
}

/**
 * Filter an array of AgentFiles to only those that belong to the current thread.
 */
export function filterFilesForThread(
  allFiles: AgentFile[],
  threadFilePaths: Set<string>
): AgentFile[] {
  // Group directory prefixes for sibling matching (e.g. .pdf, .typ, .yaml in the same folder)
  const dirPrefixes: string[] = [];
  for (const p of threadFilePaths) {
    for (const prefix of SCOPED_DIR_PREFIXES) {
      if (p.startsWith(prefix)) {
        const segments = p.split("/");
        if (segments.length >= 4) {
          dirPrefixes.push(segments.slice(0, -1).join("/") + "/");
        }
      }
    }
  }

  return allFiles.filter((f) => {
    // State files belong to the active thread's state
    if (f.source === "state") return true;

    // Exact path match
    if (threadFilePaths.has(f.path)) return true;

    // Sibling in the same scoped output directory
    for (const dir of dirPrefixes) {
      if (f.path.startsWith(dir)) return true;
    }

    return false;
  });
}

// ---------------------------------------------------------------------------
// LocalStorage Persistence Helpers
// ---------------------------------------------------------------------------

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function getThreadStoredFiles(threadId: string): string[] {
  if (!isBrowser() || !threadId) return [];
  try {
    const raw = window.localStorage.getItem(`${THREAD_FILES_KEY_PREFIX}${threadId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addThreadStoredFiles(threadId: string, paths: string[]): void {
  if (!isBrowser() || !threadId || paths.length === 0) return;
  try {
    const existing = new Set(getThreadStoredFiles(threadId));
    for (const p of paths) existing.add(p);
    window.localStorage.setItem(
      `${THREAD_FILES_KEY_PREFIX}${threadId}`,
      JSON.stringify(Array.from(existing))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function removeThreadStoredFile(threadId: string, path: string): void {
  if (!isBrowser() || !threadId) return;
  try {
    const existing = getThreadStoredFiles(threadId).filter((p) => p !== path);
    window.localStorage.setItem(
      `${THREAD_FILES_KEY_PREFIX}${threadId}`,
      JSON.stringify(existing)
    );
  } catch {
    // Ignore storage errors
  }
}

export function getPendingNewThreadFiles(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(PENDING_THREAD_FILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addPendingNewThreadFiles(paths: string[]): void {
  if (!isBrowser() || paths.length === 0) return;
  try {
    const existing = new Set(getPendingNewThreadFiles());
    for (const p of paths) existing.add(p);
    window.localStorage.setItem(PENDING_THREAD_FILES_KEY, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore storage errors
  }
}

export function removePendingNewThreadFile(path: string): void {
  if (!isBrowser()) return;
  try {
    const existing = getPendingNewThreadFiles().filter((p) => p !== path);
    window.localStorage.setItem(PENDING_THREAD_FILES_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingNewThreadFiles(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(PENDING_THREAD_FILES_KEY);
  } catch {
    // Ignore storage errors
  }
}
