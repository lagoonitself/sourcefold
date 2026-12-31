import type { ShelfAddResult, ShelfLink, ShelfLinkInput, ShelfLinkPatch } from "@sourcefold/core";
import { errorMessage } from "@/lib/utils";

// The Link Shelf (docs/dev/PLAN-shelf.md). Storage follows the app's mode, as TL;DRs do: offline
// the SQLite table through Rust (`list_shelf` and friends).

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw new Error(errorMessage(err, "The shelf couldn't be reached. Try again."));
  }
}

export async function listShelf(): Promise<ShelfLink[]> {
  return await tauriInvoke<ShelfLink[]>("list_shelf");
}

export async function addShelfLinks(inputs: ShelfLinkInput[]): Promise<ShelfAddResult> {
  return await tauriInvoke<ShelfAddResult>("add_shelf_links", { links: inputs });
}

export async function updateShelfLink(id: string, patch: ShelfLinkPatch): Promise<ShelfLink> {
  return await tauriInvoke<ShelfLink>("update_shelf_link", { id, patch });
}

export async function deleteShelfLink(id: string): Promise<void> {
  await tauriInvoke<null>("delete_shelf_link", { id });
}

export async function recordShelfOpen(id: string): Promise<ShelfLink> {
  return await tauriInvoke<ShelfLink>("open_shelf_link", { id });
}
