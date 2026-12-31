import type {
  Card,
  CardInput,
  CardPatch,
  Highlight,
  HighlightInput,
  ItemResearchPatch,
  OutlineSection,
  OutlineSectionInput,
} from "@sourcefold/core";
import type {
  AddXPostRequest,
  CaptureRequest,
  CheckUrlResult,
  Folder,
  Item,
  MergeResult,
  NativeHostStatus,
  Settings,
} from "./types";

export function isTauri(): boolean {
  return typeof window !== "undefined" && Boolean((window as any).__TAURI_INTERNALS__);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// ----------------- FOLDER OPERATIONS -----------------

export async function getFolders(includeArchived = true): Promise<Folder[]> {
  return await tauriInvoke<Folder[]>("get_folders", { includeArchived });
}

export async function createFolder(name: string, parentId?: string | null): Promise<Folder> {
  return await tauriInvoke<Folder>("create_folder", {
    name,
    parentId: parentId ?? null,
  });
}

export async function renameFolder(id: string, name: string): Promise<void> {
  return await tauriInvoke<void>("rename_folder", { id, name });
}

export async function moveFolder(
  id: string,
  parentId?: string | null,
  position = 0,
): Promise<void> {
  return await tauriInvoke<void>("move_folder", {
    id,
    parentId: parentId ?? null,
    position,
  });
}

export async function deleteFolder(id: string): Promise<void> {
  return await tauriInvoke<void>("delete_folder", { id });
}

export async function archiveProject(id: string, archived: boolean): Promise<void> {
  return await tauriInvoke<void>("archive_project", { id, archived });
}

// ----------------- ITEM OPERATIONS -----------------

export async function getItems(folderId: string): Promise<Item[]> {
  return await tauriInvoke<Item[]>("get_items", { folderId });
}

/** Every live source in every group of a project (duplicates, tags, the outline). */
export async function getProjectItems(projectId: string): Promise<Item[]> {
  return await tauriInvoke<Item[]>("list_project_items", { projectId });
}

export async function getItem(id: string): Promise<Item> {
  return await tauriInvoke<Item>("get_item", { id });
}

/**
 * The text of an item's file for the reader: front matter, title, source line, body and note
 * (docs/FILE-FORMAT.md), from the local database.
 */
export async function loadReaderText(id: string): Promise<string> {
  const item = await tauriInvoke<Item>("get_item", { id });
  return item?.markdown ?? "";
}

export async function checkUrl(url: string, folderId: string): Promise<CheckUrlResult> {
  return await tauriInvoke<CheckUrlResult>("check_url", { url, folderId });
}

export async function saveGrokipedia(url: string, folderId: string): Promise<Item> {
  return await tauriInvoke<Item>("save_grokipedia", { url, folderId });
}

export async function capture(request: CaptureRequest): Promise<Item> {
  return await tauriInvoke<Item>("capture", { request });
}

export async function addXPost(req: AddXPostRequest): Promise<[string, string]> {
  return await tauriInvoke<[string, string]>("add_x_post", { req });
}

export async function renameItem(id: string, title: string): Promise<void> {
  return await tauriInvoke<void>("rename_item", { id, title });
}

export async function moveItem(id: string, folderId: string): Promise<void> {
  return await tauriInvoke<void>("move_item", { id, folderId });
}

export async function deleteItem(id: string): Promise<void> {
  return await tauriInvoke<void>("delete_item", { id });
}

/**
 * Replaces a saved source's text with `body` (the part between the title and the note): the
 * reader's "Remove text" and "Edit as text". The file on disk is rewritten.
 */
export async function updateItemBody(id: string, body: string): Promise<void> {
  return await tauriInvoke<void>("update_item_body", { id, body });
}

export async function updateItemNote(id: string, note: string | null): Promise<void> {
  return await tauriInvoke<void>("update_item_note", { id, note });
}

// ----------------- RESEARCH: STATUS, TAGS, CARDS, OUTLINE -----------------
// Contract: docs/dev/handoff-research.md.

/** Sets some of a source's status, tags, summary, author and author type; `null` clears one. */
export async function updateItemResearch(id: string, patch: ItemResearchPatch): Promise<Item> {
  return await tauriInvoke<Item>("update_item_research", { id, patch });
}

/** Keeps `keepId` and merges the other copies into it (highlights, cards, tags, notes). */
export async function mergeItems(keepId: string, ids: string[]): Promise<MergeResult> {
  return await tauriInvoke<MergeResult>("merge_items", { keepId, ids });
}

export async function getCards(scope: { projectId: string } | { itemId: string }): Promise<Card[]> {
  return await tauriInvoke<Card[]>("list_cards", {
    projectId: "projectId" in scope ? scope.projectId : undefined,
    itemId: "itemId" in scope ? scope.itemId : undefined,
  });
}

export async function putCard(card: CardInput): Promise<Card> {
  return await tauriInvoke<Card>("put_card", { card });
}

export async function updateCard(id: string, patch: CardPatch): Promise<Card> {
  return await tauriInvoke<Card>("update_card", { id, patch });
}

export async function deleteCard(id: string): Promise<void> {
  await tauriInvoke<null>("delete_card", { id });
}

export async function getOutlineSections(projectId: string): Promise<OutlineSection[]> {
  return await tauriInvoke<OutlineSection[]>("list_outline_sections", { projectId });
}

/** Creates or replaces a section; a new title also renames that tag on the project's sources. */
export async function putOutlineSection(section: OutlineSectionInput): Promise<OutlineSection> {
  return await tauriInvoke<OutlineSection>("put_outline_section", { section });
}

/** Deletes a section; its cards go back to the pile. */
export async function deleteOutlineSection(id: string): Promise<void> {
  await tauriInvoke<null>("delete_outline_section", { id });
}

// ----------------- HIGHLIGHTS -----------------
// Contract: docs/dev/handoff-highlights.md.

export async function getHighlights(
  scope: { itemId: string } | { folderId: string },
): Promise<Highlight[]> {
  return await tauriInvoke<Highlight[]>("list_highlights", {
    itemId: "itemId" in scope ? scope.itemId : undefined,
    folderId: "folderId" in scope ? scope.folderId : undefined,
  });
}

export async function putHighlight(highlight: HighlightInput): Promise<Highlight> {
  return await tauriInvoke<Highlight>("put_highlight", { highlight });
}

export async function updateHighlightNote(id: string, note: string | null): Promise<Highlight> {
  return await tauriInvoke<Highlight>("update_highlight_note", { id, note });
}

export async function deleteHighlight(id: string): Promise<void> {
  await tauriInvoke<null>("delete_highlight", { id });
}

export async function createStandaloneNote(
  folderId: string,
  title: string,
  markdown: string,
): Promise<Item> {
  return await tauriInvoke<Item>("create_note", {
    folderId,
    title,
    markdown,
  });
}

export async function updateStandaloneNote(
  id: string,
  title: string,
  markdown: string,
): Promise<void> {
  return await tauriInvoke<void>("update_note", {
    id,
    title: title || null,
    markdown,
  });
}

function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read that file."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

/** Adds an image to a group; it is saved on this computer. */
export async function addImage(folderId: string, file: File): Promise<Item> {
  const dataBase64 = await readAsBase64(file);
  return await tauriInvoke<Item>("add_image", {
    folderId,
    fileName: file.name || "image",
    mimeType: file.type,
    dataBase64,
  });
}

/** Opens an image in the system image viewer. */
export async function openImage(item: Pick<Item, "id">): Promise<void> {
  return await tauriInvoke<void>("open_item_file", { id: item.id });
}

/** Sources whose title has every word of the query, best first; `projectId` null means all. */
export async function searchTitles(
  query: string,
  projectId: string | null,
  limit: number,
): Promise<Item[]> {
  return await tauriInvoke<Item[]>("search_titles", { query, projectId, limit });
}

// ----------------- SETTINGS OPERATIONS -----------------

export async function getSettings(): Promise<Settings> {
  if (isTauri()) {
    return await tauriInvoke<Settings>("get_settings");
  }
  return {
    storage_dir: "",
    theme: "system",
    native_host_installed: false,
  };
}

export async function updateSettings(settings: Partial<Settings>): Promise<void> {
  if (isTauri()) {
    return await tauriInvoke<void>("update_settings", { settings });
  }
}

export async function installNativeHost(): Promise<NativeHostStatus> {
  if (isTauri()) {
    return await tauriInvoke<NativeHostStatus>("install_native_host");
  }
  return {
    installed: false,
    message: "Native messaging is only available in the desktop app",
  };
}

export async function getNativeHostStatus(): Promise<NativeHostStatus> {
  if (isTauri()) {
    return await tauriInvoke<NativeHostStatus>("get_native_host_status");
  }
  return {
    installed: false,
    message: "Native messaging is only available in the desktop app",
  };
}
