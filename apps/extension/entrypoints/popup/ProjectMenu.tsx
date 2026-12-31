import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import type { ProjectSection } from "../../lib/folder-tree";

interface ProjectMenuProps {
  sections: ProjectSection[];
  currentId: string;
  disabled?: boolean;
  onSelect: (projectId: string) => void;
  onCreate: (name: string) => Promise<boolean>;
  /** The project's groups. The list of projects takes their place while it is open. */
  children: ReactNode;
}

const FILTER_FROM = 7;

/** The open project and its groups. Its name opens the projects, to switch or start a new one. */
export function ProjectMenu({
  sections,
  currentId,
  disabled,
  onSelect,
  onCreate,
  children,
}: ProjectMenuProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const current = sections.find((s) => s.project.id === currentId);
  const q = query.trim().toLowerCase();
  const visible = q ? sections.filter((s) => s.project.name.toLowerCase().includes(q)) : sections;
  const showFilter = sections.length >= FILTER_FROM;

  const close = (refocus = true) => {
    setOpen(false);
    setQuery("");
    setCreating(false);
    setNewName("");
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const index = Math.max(
      0,
      visible.findIndex((s) => s.project.id === currentId),
    );
    setHighlighted(index);
    requestAnimationFrame(() => {
      if (firstFieldRef.current) firstFieldRef.current.focus();
      else listRef.current?.focus();
    });
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
    // Runs when the menu opens, not on every filter change.
  }, [open]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  const choose = (projectId: string) => {
    onSelect(projectId);
    close();
  };

  const submitNew = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    const ok = await onCreate(name);
    setBusy(false);
    if (ok) close();
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (creating) {
        setCreating(false);
        setNewName("");
      } else {
        close();
      }
      return;
    }
    if (creating) {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        void submitNew();
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setHighlighted((i) => (visible.length ? (i + step + visible.length) % visible.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const section = visible[highlighted];
      if (section) choose(section.project.id);
    }
  };

  return (
    <section className="destination" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="project-trigger"
        onClick={() => (open ? close() : setOpen(true))}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Switch project"
      >
        <span className="project-trigger-name">{current?.project.name ?? "Choose a project"}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>

      {!open ? (
        children
      ) : (
        <div className="projects" onKeyDown={onMenuKeyDown}>
          {showFilter && !creating && (
            <div className="find">
              <Search size={15} aria-hidden="true" />
              <input
                ref={firstFieldRef}
                type="text"
                value={query}
                placeholder="Find a project"
                aria-label="Find a project"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlighted(0);
                }}
              />
            </div>
          )}
          {!creating && (
            <div ref={listRef} className="rows" role="listbox" aria-label="Projects" tabIndex={-1}>
              {visible.length === 0 ? (
                <p className="empty">No projects match “{query.trim()}”.</p>
              ) : (
                visible.map((section, index) => {
                  const isCurrent = section.project.id === currentId;
                  return (
                    <button
                      key={section.project.id}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      data-index={index}
                      tabIndex={-1}
                      className={`row row-main${index === highlighted ? " is-selected" : ""}`}
                      onMouseEnter={() => setHighlighted(index)}
                      onClick={() => choose(section.project.id)}
                    >
                      <span className="row-name">{section.project.name}</span>
                      {isCurrent && <Check size={15} aria-hidden="true" className="row-saved" />}
                      <span className="row-count">
                        {section.groups.length === 1
                          ? "1 group"
                          : `${section.groups.length} groups`}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
          {creating ? (
            <div className="inline-create">
              <input
                type="text"
                className="input-field"
                value={newName}
                placeholder="Project name"
                aria-label="Project name"
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitNew()}
                disabled={!newName.trim() || busy}
              >
                {busy ? "Creating…" : "Create"}
              </button>
            </div>
          ) : (
            <button type="button" className="row row-main" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden="true" />
              <span className="row-name">New project</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
