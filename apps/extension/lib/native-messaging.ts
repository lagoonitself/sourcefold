import { browser } from "wxt/browser";

export const NATIVE_HOST_NAME = "com.sourcefold.native";
/** Long enough for a save that fetches the page or its pictures first. */
export const NATIVE_TIMEOUT_MS = 60_000;

/** The app answered, and its answer is an error (as opposed to not being reachable). */
export class NativeAnswerError extends Error {
  readonly code?: string;
  readonly folderName?: string;
  readonly folderId?: string;

  constructor(message: string, code?: string, folderName?: string, folderId?: string) {
    super(message);
    this.name = "NativeAnswerError";
    this.code = code;
    this.folderName = folderName;
    this.folderId = folderId;
  }
}

export async function sendNativeMessage<T>(
  payload: any,
  timeoutMs: number = NATIVE_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Native messaging timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  const sendPromise = new Promise<T>((resolve, reject) => {
    try {
      const chromeRuntime = (globalThis as any)?.chrome?.runtime;

      if (typeof browser !== "undefined" && browser?.runtime?.sendNativeMessage) {
        browser.runtime
          .sendNativeMessage(NATIVE_HOST_NAME, payload)
          .then((res: any) => resolve(res))
          .catch((err: any) => {
            const error = err instanceof Error ? err : new Error(String(err));
            reject(error);
          });
      } else if (chromeRuntime?.sendNativeMessage) {
        chromeRuntime.sendNativeMessage(NATIVE_HOST_NAME, payload, (response: any) => {
          if (chromeRuntime.lastError) {
            reject(new Error(chromeRuntime.lastError.message || "Native messaging error"));
          } else {
            resolve(response);
          }
        });
      } else {
        reject(new Error("Native messaging is not supported in this environment"));
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      reject(error);
    }
  });

  try {
    const raw = (await Promise.race([sendPromise, timeoutPromise])) as any;
    if (raw === undefined || raw === null) {
      throw new Error("No response received from native messaging host");
    }
    if (typeof raw === "object") {
      const obj = raw as Record<string, any>;
      if ("error" in obj && obj.error) {
        const msg =
          typeof obj.error === "string"
            ? obj.error
            : obj.error?.message || JSON.stringify(obj.error);
        const details = typeof obj.error === "object" ? obj.error : {};
        throw new NativeAnswerError(msg, details.code, details.folder_name, details.folder_id);
      }
      if ("ok" in obj && obj.ok === false) {
        throw new NativeAnswerError(obj.error || "The Sourcefold app refused the request.");
      }
      if ("data" in obj && obj.data !== undefined) {
        return obj.data as T;
      }
    }
    return raw as T;
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}
