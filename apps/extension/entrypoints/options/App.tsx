import React, { useState } from "react";
import { browser } from "wxt/browser";
import { listFolders } from "../../lib/api";
import { localServerFetch } from "../../lib/local-server";
import { resolveTarget } from "../../lib/target";

type Status = { message: string; isError: boolean } | null;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p className={`status-message ${status.isError ? "status-error" : "status-success"}`}>
      {status.message}
    </p>
  );
}

export default function App() {
  const [testResult, setTestResult] = useState<Status>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [registerResult, setRegisterResult] = useState<Status>(null);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const target = await resolveTarget({ forceRefresh: true });
      if (target.type === "missing") {
        setTestResult({ message: target.displayLabel, isError: true });
        return;
      }
      const projects = (await listFolders()).filter((f) => !f.parent_id).length;
      setTestResult({
        message: `Connected. ${projects} ${projects === 1 ? "project" : "projects"}.`,
        isError: false,
      });
    } catch (err: unknown) {
      setTestResult({ message: errorText(err, "Couldn't connect."), isError: true });
    } finally {
      setIsTesting(false);
    }
  };

  const handleRegister = async () => {
    setIsRegistering(true);
    setRegisterResult(null);
    try {
      const res = await localServerFetch("/api/native-host/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extension_id: browser.runtime.id }),
      });
      const json = await res.json().catch(() => null);
      setRegisterResult(
        res.ok
          ? { message: "Done. Saving now works while the app is closed too.", isError: false }
          : { message: json?.error?.message || "The app refused the request.", isError: true },
      );
    } catch {
      setRegisterResult({ message: "Open the Sourcefold app first.", isError: true });
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="options-page">
      <div className="options-container">
        <header className="options-head">
          <img src="/icon/128.png" alt="" width={48} height={48} />
          <h1 className="options-title">Sourcefold extension</h1>
        </header>

        <section className="options-section">
          <h2 className="options-section-title">Connection</h2>
          <p className="form-help">
            Everything you save goes to the Sourcefold app on this computer. The app doesn&apos;t
            have to be open, but it must have been opened once.
          </p>
          <div className="options-buttons">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleTestConnection()}
              disabled={isTesting}
            >
              {isTesting ? "Testing…" : "Test connection"}
            </button>
          </div>
          <StatusLine status={testResult} />
        </section>

        {!import.meta.env.FIREFOX && (
          <section className="options-section">
            <h2 className="options-section-title">Save while the app is closed</h2>
            <p className="form-help">
              The app sets this up when it starts. Use this button if saving only works while the
              app is open.
            </p>
            <div className="options-buttons">
              <button
                type="button"
                className="btn-outline"
                onClick={() => void handleRegister()}
                disabled={isRegistering}
              >
                {isRegistering ? "Setting up…" : "Set up again"}
              </button>
            </div>
            <StatusLine status={registerResult} />
          </section>
        )}
      </div>
    </div>
  );
}
