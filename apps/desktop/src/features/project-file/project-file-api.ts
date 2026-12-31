import {
  projectFileName,
  type ProjectFileProgress,
  type ProjectFileSummary,
  type SkippedSource,
} from "@sourcefold/core/project-file";

// Download and import a project file (docs/PROJECT-FILE.md). Rust reads and writes the local
// database and the files on disk.

const FILTERS = [{ name: "Sourcefold project", extensions: ["sourcefold", "zip"] }];

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** Asks where to save the file. Null when the user cancels. */
export async function chooseExportPath(projectName: string): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  return await save({ defaultPath: projectFileName(projectName), filters: FILTERS });
}

/** Asks which file to import. Null when the user cancels. */
export async function chooseImportPath(): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ multiple: false, directory: false, filters: FILTERS });
  return typeof picked === "string" ? picked : null;
}

export interface ExportOutcome {
  skipped: SkippedSource[];
}

export interface RunOptions {
  signal: AbortSignal;
  onProgress: (progress: ProjectFileProgress) => void;
}

/**
 * Runs an export or import: its `project-file-progress` events go to
 * `onProgress`, and aborting `signal` asks Rust to stop at its next step.
 */
async function runWithProgress<T>(
  { signal, onProgress }: RunOptions,
  run: () => Promise<T>,
): Promise<T> {
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<ProjectFileProgress>("project-file-progress", (event) =>
    onProgress(event.payload),
  );
  const cancel = () => void tauriInvoke<void>("project_file_cancel").catch(() => {});
  signal.addEventListener("abort", cancel);
  try {
    return await run();
  } finally {
    signal.removeEventListener("abort", cancel);
    unlisten();
  }
}

export async function exportProjectFile(
  projectId: string,
  path: string,
  { signal, onProgress }: RunOptions,
): Promise<ExportOutcome> {
  const report = await runWithProgress({ signal, onProgress }, () =>
    tauriInvoke<{ file_name: string; skipped: SkippedSource[] }>("project_file_export", {
      projectId,
      path,
    }),
  );
  return { skipped: report.skipped };
}

/** A file picked for import, checked and ready to preview. */
export interface OpenedProjectFile {
  path: string;
  summary: ProjectFileSummary;
}

/** Reads and checks the whole file before anything is imported. Throws with the reason it can't. */
export async function openProjectFile(path: string): Promise<OpenedProjectFile> {
  const summary = await tauriInvoke<ProjectFileSummary>("project_file_inspect", { path });
  return { path, summary };
}

export interface ImportOutcome {
  projectId: string;
  name: string;
  skipped: SkippedSource[];
}

export async function importProjectFile(
  file: OpenedProjectFile,
  { signal, onProgress }: RunOptions,
): Promise<ImportOutcome> {
  const report = await runWithProgress({ signal, onProgress }, () =>
    tauriInvoke<{
      project_id: string;
      name: string;
      skipped: SkippedSource[];
    }>("project_file_import", { path: file.path }),
  );
  return { projectId: report.project_id, name: report.name, skipped: report.skipped };
}
