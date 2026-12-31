import * as React from "react";
import {
  BookOpenText,
  Bot,
  Check,
  CircleAlert,
  Laptop,
  Moon,
  Newspaper,
  Palette,
  ScrollText,
  Search,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import type { NativeHostStatus, Settings } from "@/lib/types";
import { getNativeHostStatus, getSettings, installNativeHost, updateSettings } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ClaudeSettings } from "../claude/ClaudeSettings";
import { SubstackCookieSettings } from "../substack/SubstackCookieSettings";
import { SearchSettings } from "../search/SearchSettings";
import { TldrSettings } from "../tldr/TldrSettings";
import { ReaderSettingsPanel } from "../reader/ReaderSettings";
import { OPEN_SETTINGS_EVENT } from "../tldr/tldr-settings-link";

export interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTheme: "light" | "dark" | "system";
  onThemeChange: (theme: "light" | "dark" | "system") => void;
}

type SettingsSection =
  "general" | "appearance" | "reading" | "search" | "tldr" | "claude" | "substack";

interface SectionConfig {
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SECTIONS: SectionConfig[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "reading", label: "Reading", icon: BookOpenText },
  { id: "search", label: "Search", icon: Search },
  { id: "tldr", label: "TL;DR", icon: ScrollText },
  { id: "claude", label: "Claude", icon: Bot },
  { id: "substack", label: "Substack", icon: Newspaper },
];

export function SettingsDialog({
  open,
  onOpenChange,
  currentTheme,
  onThemeChange,
}: SettingsDialogProps) {
  const [activeSection, setActiveSection] = React.useState<SettingsSection>("general");

  // "Set up TL;DRs" and similar links open Settings at their section.
  React.useEffect(() => {
    const onOpenAt = (event: Event) => {
      const section = (event as CustomEvent<{ section?: string }>).detail?.section;
      if (SECTIONS.some((s) => s.id === section)) setActiveSection(section as SettingsSection);
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpenAt);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpenAt);
  }, []);
  const [settings, setSettings] = React.useState<Settings | null>(null);
  const [storagePath, setStoragePath] = React.useState("");
  const [hostStatus, setHostStatus] = React.useState<NativeHostStatus | null>(null);
  const [isInstalling, setIsInstalling] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;

    async function load() {
      try {
        const s = await getSettings();
        setSettings(s);
        setStoragePath(s.storage_dir || "");
      } catch (e) {
        console.error("Failed to load settings", e);
      }

      try {
        const status = await getNativeHostStatus();
        setHostStatus(status);
      } catch (e) {
        console.error("Failed to load native host status", e);
      }
    }

    void load();
  }, [open]);

  const handleSaveSettings = async () => {
    setIsSaving(true);
    try {
      await updateSettings({
        storage_dir: storagePath.trim(),
        theme: currentTheme,
      });
      toast.success("Settings saved");
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleInstallHost = async () => {
    setIsInstalling(true);
    try {
      const res = await installNativeHost();
      setHostStatus(res);
      toast.success("Browser extension connected");
    } catch (err: any) {
      toast.error(err.message || "Couldn't connect the browser extension");
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[760px] h-[560px] max-h-[calc(100dvh-32px)] p-0 overflow-hidden flex flex-col sm:flex-row">
        {/* Left Nav Pane (200px, bg-muted/60, rounded on left side; horizontal chips below 640px) */}
        <div className="w-full sm:w-[200px] sm:h-full flex flex-row sm:flex-col p-3 gap-1 shrink-0 bg-muted/60 border-b sm:border-b-0 sm:border-r border-border sm:rounded-l-[16px] overflow-x-auto sm:overflow-y-auto">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={cn(
                  "h-8 flex items-center gap-2.5 px-3 rounded-[8px] text-[13px] font-medium transition-colors cursor-pointer select-none whitespace-nowrap",
                  isActive
                    ? "bg-background shadow-raised text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/40",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-foreground" : "text-muted-foreground",
                  )}
                />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Content Pane (scrollable) */}
        <div className="flex-1 flex flex-col h-full min-w-0 bg-card overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 pr-10">
            {/* Section Header */}
            <h2 className="font-serif text-[22px] font-medium leading-[28px] tracking-[-0.012em] text-foreground mb-6">
              {activeSection === "general" && "General"}
              {activeSection === "appearance" && "Appearance"}
              {activeSection === "reading" && "Reading"}
              {activeSection === "search" && "Search"}
              {activeSection === "tldr" && "TL;DR"}
              {activeSection === "claude" && "Claude"}
              {activeSection === "substack" && "Substack"}
            </h2>

            {/* Section Content */}
            {activeSection === "general" && (
              <div className="flex flex-col gap-5">
                {/* Storage Directory Row */}
                <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13.5px] font-medium text-foreground">
                      Storage directory
                    </span>
                    <p className="text-[12.5px] leading-[18px] text-muted-foreground">
                      Folder on this computer where your sources are saved as Markdown files.
                    </p>
                  </div>
                  <Input
                    value={storagePath}
                    onChange={(e) => setStoragePath(e.target.value)}
                    placeholder="Path to folder"
                    className="font-mono text-xs"
                  />
                </div>

                {/* Browser extension native messaging */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[13.5px] font-medium text-foreground">
                        Browser extension
                      </span>
                      <p className="text-[12.5px] leading-[18px] text-muted-foreground">
                        Lets the Sourcefold extension in Zen, Firefox, Chrome or Chromium save to
                        this app, even while it is closed.
                      </p>
                    </div>
                    <div className="shrink-0 pt-0.5">
                      {hostStatus?.installed ? (
                        <span className="inline-flex items-center gap-1 rounded-[6px] bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                          <Check className="size-3" />
                          Installed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[6px] bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          <CircleAlert className="size-3" />
                          Not registered
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleInstallHost}
                      disabled={isInstalling}
                    >
                      {isInstalling
                        ? "Installing..."
                        : hostStatus?.installed
                          ? "Connect again"
                          : "Connect the extension"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {activeSection === "reading" && (
              <div className="flex flex-col gap-4">
                <p className="text-[12.5px] leading-[18px] text-muted-foreground">
                  How the reader shows every source. The same settings are under Aa in the
                  reader&apos;s toolbar (press a), where you see each change as you make it.
                </p>
                <ReaderSettingsPanel className="max-w-[360px]" />
              </div>
            )}

            {activeSection === "appearance" && (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13.5px] font-medium text-foreground">Theme</span>
                    <p className="text-[12.5px] leading-[18px] text-muted-foreground">
                      Select how Sourcefold looks on your desktop.
                    </p>
                  </div>

                  {/* Three small cards with preview */}
                  <div className="grid grid-cols-3 gap-3 pt-1">
                    {/* Light Theme Card */}
                    <button
                      type="button"
                      onClick={() => onThemeChange("light")}
                      className={cn(
                        "group flex flex-col items-center gap-2 rounded-[10px] border border-border p-2 transition-all cursor-pointer text-left",
                        currentTheme === "light"
                          ? "ring-2 ring-primary ring-offset-2 ring-offset-card border-transparent font-medium text-foreground"
                          : "hover:bg-muted/40 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <div
                        className="h-16 w-full rounded-[6px] p-2 flex flex-col justify-end overflow-hidden"
                        style={{ backgroundColor: "#e8eaee", borderColor: "#e1e4ea" }}
                      >
                        <div
                          className="h-9 w-full rounded-[4px] p-1.5 flex flex-col justify-center gap-1 shadow-xs"
                          style={{ backgroundColor: "#fcfcfb" }}
                        >
                          <div
                            className="h-1 w-7 rounded-full"
                            style={{ backgroundColor: "#15181e" }}
                          />
                          <div
                            className="h-1 w-11 rounded-full"
                            style={{ backgroundColor: "#979eaa" }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[12.5px]">
                        <Sun className="size-3.5" />
                        <span>Light</span>
                      </div>
                    </button>

                    {/* Dark Theme Card */}
                    <button
                      type="button"
                      onClick={() => onThemeChange("dark")}
                      className={cn(
                        "group flex flex-col items-center gap-2 rounded-[10px] border border-border p-2 transition-all cursor-pointer text-left",
                        currentTheme === "dark"
                          ? "ring-2 ring-primary ring-offset-2 ring-offset-card border-transparent font-medium text-foreground"
                          : "hover:bg-muted/40 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <div className="dark w-full">
                        <div
                          className="h-16 w-full rounded-[6px] p-2 flex flex-col justify-end overflow-hidden"
                          style={{ backgroundColor: "#0e0f13", borderColor: "#2a2e36" }}
                        >
                          <div
                            className="h-9 w-full rounded-[4px] p-1.5 flex flex-col justify-center gap-1 shadow-xs"
                            style={{ backgroundColor: "#17191e" }}
                          >
                            <div
                              className="h-1 w-7 rounded-full"
                              style={{ backgroundColor: "#ecedef" }}
                            />
                            <div
                              className="h-1 w-11 rounded-full"
                              style={{ backgroundColor: "#5e6573" }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[12.5px]">
                        <Moon className="size-3.5" />
                        <span>Dark</span>
                      </div>
                    </button>

                    {/* System Theme Card */}
                    <button
                      type="button"
                      onClick={() => onThemeChange("system")}
                      className={cn(
                        "group flex flex-col items-center gap-2 rounded-[10px] border border-border p-2 transition-all cursor-pointer text-left",
                        currentTheme === "system"
                          ? "ring-2 ring-primary ring-offset-2 ring-offset-card border-transparent font-medium text-foreground"
                          : "hover:bg-muted/40 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <div className="h-16 w-full rounded-[6px] overflow-hidden flex border border-border">
                        <div
                          className="w-1/2 h-full p-1.5 flex flex-col justify-end"
                          style={{ backgroundColor: "#e8eaee" }}
                        >
                          <div
                            className="h-9 w-full rounded-l-[4px] p-1 flex flex-col justify-center gap-1 shadow-xs"
                            style={{ backgroundColor: "#fcfcfb" }}
                          >
                            <div
                              className="h-1 w-5 rounded-full"
                              style={{ backgroundColor: "#15181e" }}
                            />
                            <div
                              className="h-1 w-6 rounded-full"
                              style={{ backgroundColor: "#979eaa" }}
                            />
                          </div>
                        </div>
                        <div className="dark w-1/2 h-full">
                          <div
                            className="w-full h-full p-1.5 flex flex-col justify-end"
                            style={{ backgroundColor: "#0e0f13" }}
                          >
                            <div
                              className="h-9 w-full rounded-r-[4px] p-1 flex flex-col justify-center gap-1 shadow-xs"
                              style={{ backgroundColor: "#17191e" }}
                            >
                              <div
                                className="h-1 w-5 rounded-full"
                                style={{ backgroundColor: "#ecedef" }}
                              />
                              <div
                                className="h-1 w-6 rounded-full"
                                style={{ backgroundColor: "#5e6573" }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[12.5px]">
                        <Laptop className="size-3.5" />
                        <span>System</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeSection === "search" && <SearchSettings open={open} />}

            {activeSection === "tldr" && <TldrSettings open={open} />}

            {activeSection === "claude" && <ClaudeSettings />}

            {activeSection === "substack" && <SubstackCookieSettings open={open} />}
          </div>

          {/* Footer Bar */}
          <div className="px-6 py-3 border-t border-border flex items-center justify-end gap-2 shrink-0 bg-card">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveSettings} disabled={isSaving}>
              {isSaving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
