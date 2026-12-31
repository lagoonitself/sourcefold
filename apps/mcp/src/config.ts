import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Where the desktop app keeps its data on this computer.

/** The desktop app's data folder, the same as Rust's `dirs::data_local_dir()/Sourcefold`. */
export function appDataDir(env: NodeJS.ProcessEnv = process.env, platform = process.platform) {
  if (platform === "win32") {
    return join(env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "Sourcefold");
  }
  if (platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "Sourcefold");
  }
  return join(env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "Sourcefold");
}

export function readJsonFile<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

/** What the running app writes on every start: its port and a new key. */
export interface AgentFile {
  port?: number;
  key?: string;
}

export function readAgentFile(): AgentFile | null {
  return readJsonFile<AgentFile>(join(appDataDir(), "agent.json"));
}

/**
 * For every request to the desktop app: one connection per request. The app's web server can leave
 * a new connection waiting for an idle one to close, so calls made together stalled for 4 to 8
 * seconds when Node kept connections open for reuse.
 */
export const ONE_REQUEST_PER_CONNECTION = { Connection: "close" };
