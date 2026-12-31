import React, { useEffect, useRef, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import type { FolderTreeItem } from "../../lib/folder-tree";

export interface VisibleGroup {
  item: FolderTreeItem;
  /** Indent level inside the project: 0 for a top-level group. */
  level: number;
  /** Parent group names, shown while filtering because the tree indent is gone then. */
  hint?: string;
}

interface GroupListProps {
  groups: VisibleGroup[];
  selectedId: string;
  savedIds: Set<string>;
  showFilter: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  filterRef: React.RefObject<HTMLInputElement | null>;
  onSelect: (groupId: string) => void;
  onActivate: (groupId: string) => void;
  onCreate: (name: string, insideSelected: boolean) => Promise<boolean>;
  selectedName?: string;
  disabled?: boolean;
  emptyProject: boolean;
}

/** The open project's groups. Click picks one; its Save button, a double-click or Enter saves there. */
export function GroupList({
  groups,
  selectedId,
  savedIds,
  showFilter,
  query,
  onQueryChange,
  filterRef,
  onSelect,
  onActivate,
  onCreate,
  selectedName,
  disabled,
  emptyProject,
}: GroupListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [inside, setInside] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  useEffect(() => {
    if (emptyProject) setCreating(true);
  }, [emptyProject]);

  const cancel = () => {
    setCreating(false);
    setName("");
    setInside(false);
  };

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    const ok = await onCreate(trimmed, inside && Boolean(selectedId));
    setBusy(false);
    if (ok) cancel();
  };

  const field = (
    <div className="group-create">
      <div className="inline-create">
        <input
          type="text"
          className="input-field"
          placeholder={emptyProject ? "Name your first group" : "Group name"}
          aria-label="Group name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              void submit();
            } else if (e.key === "Escape" && !emptyProject) {
              e.preventDefault();
              e.stopPropagation();
              cancel();
            }
          }}
          autoFocus
        />
        <button
          type="button"
          className="btn-primary"
          onClick={() => void submit()}
          disabled={!name.trim() || busy}
        >
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
      {selectedName && !emptyProject && (
        <label className="checkbox-label">
          <input type="checkbox" checked={inside} onChange={(e) => setInside(e.target.checked)} />
          <span>Inside {selectedName}</span>
        </label>
      )}
    </div>
  );

  return (
    <div className="groups">
      {!emptyProject && (
        <button
          type="button"
          className="btn-icon group-new"
          onClick={() => (creating ? cancel() : setCreating(true))}
          disabled={disabled}
          aria-expanded={creating}
          title={creating ? "Cancel" : "New group"}
          aria-label={creating ? "Cancel" : "New group"}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      )}
      {creating && field}

      {showFilter && !creating && (
        <div className="find">
          <Search size={15} aria-hidden="true" />
          <input
            ref={filterRef}
            type="text"
            value={query}
            placeholder="Find a group"
            aria-label="Find a group"
            onChange={(e) => onQueryChange(e.target.value)}
            disabled={disabled}
          />
        </div>
      )}

      {emptyProject ? (
        <p className="empty">Pages are saved into groups, for example “Interviews”.</p>
      ) : (
        <div ref={listRef} className="rows" role="listbox" aria-label="Groups">
          {groups.length === 0 ? (
            <p className="empty">No groups match “{query.trim()}”.</p>
          ) : (
            groups.map(({ item, level, hint }) => {
              const selected = item.id === selectedId;
              const saved = savedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  role="presentation"
                  data-group-id={item.id}
                  className={`row${selected ? " is-selected" : ""}`}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    tabIndex={-1}
                    className="row-main"
                    style={{ paddingLeft: 12 + level * 16 }}
                    onClick={() => onSelect(item.id)}
                    onDoubleClick={() => onActivate(item.id)}
                    disabled={disabled}
                    title={hint ? `${hint} / ${item.name}` : item.name}
                  >
                    <span className="row-name">
                      {item.name}
                      {hint && <span className="row-hint">{hint}</span>}
                    </span>
                    {saved && <Check size={15} aria-label="Saved here" className="row-saved" />}
                    {typeof item.itemCount === "number" && (
                      <span className="row-count">{item.itemCount}</span>
                    )}
                  </button>
                  {!saved && !disabled && (
                    <button
                      type="button"
                      className="row-save"
                      tabIndex={-1}
                      onClick={() => onActivate(item.id)}
                      aria-label={`Save to ${item.name}`}
                    >
                      Save
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
