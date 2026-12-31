import type { CaptureRequest, XPostCapture } from "@sourcefold/core";
import { NativeAnswerError, sendNativeMessage } from "./native-messaging";
import { APP_NOT_FOUND_LABEL, invalidateTargetCache, resolveTarget } from "./target";
import { DEFAULT_DESKTOP_HTTP, localServerFetch } from "./local-server";

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  position: number;
  item_count?: number;
}

export interface SavedItem {
  id: string;
  folder_id: string;
  kind: string;
  title: string;
  source_url?: string;
  canonical_url?: string;
  status: string;
}

export interface CheckUrlResult {
  exists: boolean;
  item_id?: string;
  title?: string;
  folder_id?: string;
  folder_name?: string;
  /** Another group of the same project that has the page. */
  elsewhere?: { folder_id: string };
}

export interface RecentXItem {
  id: string;
  title: string;
  canonical_url: string;
  saved_at: string;
  /** Missing from the desktop app's answer. */
  post_count?: number;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  folderName?: string;
  /** For a duplicate: the group that has the page, which may not be the one it was saved to. */
  folderId?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    folderName?: string,
    folderId?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.folderName = folderName;
    this.folderId = folderId;
  }
}

/**
 * Normalize a Sourcefold response envelope so callers can handle either:
 *  - Wrapped:  { data: [...] } or { data: { ... } }
 *  - Raw:      [...] or { ... }
 *
 * Always returns the inner `data` payload when present, otherwise the raw value.
 */
export function unwrapResponse<T = any>(payload: any): T {
  if (Array.isArray(payload)) return payload as T;
  if (payload && typeof payload === "object") {
    if (Object.prototype.hasOwnProperty.call(payload, "data") && payload.data !== undefined) {
      return payload.data as T;
    }
  }
  return payload as T;
}

/**
 * Make an HTTP request to the open desktop app's local server.
 */
export async function apiFetchDesktopHttp<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await localServerFetch(path, {
      ...init,
      headers,
    });
  } catch {
    invalidateTargetCache();
    throw new ApiError(
      `Couldn't reach Sourcefold desktop app at ${DEFAULT_DESKTOP_HTTP}. Check that the app is running.`,
      0,
    );
  }

  let json: any = null;
  try {
    json = await response.json();
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const message =
      json?.error?.message ||
      `Sourcefold desktop returned ${response.status}: ${response.statusText}`;
    const code = json?.error?.code;
    const folderName = json?.error?.folder_name;
    throw new ApiError(message, response.status, code, folderName, json?.error?.folder_id);
  }

  return unwrapResponse<T>(json);
}

async function executeWithTarget<T>(
  nativePayload: any,
  httpPath: string,
  httpInit?: RequestInit,
): Promise<T> {
  const target = await resolveTarget();
  if (target.type === "missing") throw new ApiError(target.displayLabel, 0);
  if (target.transport === "http") return apiFetchDesktopHttp<T>(httpPath, httpInit);

  try {
    return unwrapResponse<T>(await sendNativeMessage<any>(nativePayload));
  } catch (err) {
    if (err instanceof NativeAnswerError) {
      const status = err.code === "duplicate" ? 409 : 400;
      throw new ApiError(err.message, status, err.code, err.folderName, err.folderId);
    }
    invalidateTargetCache();
    throw new ApiError(err instanceof Error ? err.message : APP_NOT_FOUND_LABEL, 0);
  }
}

/** One request to the app. Used by features that add their own routes, such as the shelf. */
export function sourcefoldRequest<T>(
  nativePayload: any,
  httpPath: string,
  httpInit?: RequestInit,
): Promise<T> {
  return executeWithTarget<T>(nativePayload, httpPath, httpInit);
}

export async function listFolders(): Promise<Folder[]> {
  return executeWithTarget<Folder[]>({ type: "list_folders" }, "/api/folders");
}

export async function createFolder(params: {
  name: string;
  parent_id?: string | null;
}): Promise<Folder> {
  return executeWithTarget<Folder>(
    {
      type: "create_folder",
      name: params.name,
      parent_id: params.parent_id,
    },
    "/api/folders",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
  );
}

/** Whether the link is already saved in this group (other groups can hold their own copy). */
export async function checkUrl(url: string, folder_id: string): Promise<CheckUrlResult> {
  return executeWithTarget<CheckUrlResult>(
    {
      type: "check_url",
      url,
      folder_id,
    },
    "/api/items/check",
    {
      method: "POST",
      body: JSON.stringify({ url, folder_id }),
    },
  );
}

export async function saveGrokipedia(url: string, folder_id: string): Promise<{ item: SavedItem }> {
  return executeWithTarget<{ item: SavedItem }>(
    {
      type: "save_grokipedia",
      url,
      folder_id,
    },
    "/api/grokipedia",
    {
      method: "POST",
      body: JSON.stringify({ url, folder_id }),
    },
  );
}

export async function capture(
  body: CaptureRequest,
): Promise<{ item: SavedItem; unavailable?: boolean }> {
  return executeWithTarget<{ item: SavedItem; unavailable?: boolean }>(
    {
      type: "capture",
      ...body,
    },
    "/api/capture",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

/** Recent X threads in the project that holds this group. */
export async function recentXItems(folderId: string): Promise<RecentXItem[]> {
  return executeWithTarget<RecentXItem[]>(
    {
      type: "recent_x_items",
      folder_id: folderId,
    },
    `/api/x/recent?folder=${encodeURIComponent(folderId)}`,
  );
}

export async function addXPost(
  itemId: string,
  params: { post: XPostCapture; parent_post_url?: string },
): Promise<{ item_id: string; post_id: string }> {
  return executeWithTarget<{ item_id: string; post_id: string }>(
    {
      type: "add_x_post",
      item_id: itemId,
      post: params.post,
      parent_post_url: params.parent_post_url,
    },
    `/api/x/${itemId}/posts`,
    {
      method: "POST",
      body: JSON.stringify(params),
    },
  );
}
