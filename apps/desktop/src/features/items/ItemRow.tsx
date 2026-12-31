import * as React from "react";
import { motion } from "motion/react";
import {
  BookOpen,
  Copy,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  Loader2,
  MessageSquare,
  MoreVertical,
  Pencil,
  Tag,
  Trash2,
} from "lucide-react";
import type { ItemTldr } from "@sourcefold/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { Kbd } from "@/components/ui/Kbd";
import type { Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { opensInReader } from "../reader/open-decision";
import { TagChips, TriageMark, researchMetaLine } from "../research/source-info";
import { isMacPlatform } from "../shortcuts/key-utils";
import {
  formatSavedDate,
  getSourceKind,
  getSourceMetaLine,
  SourceTile,
  StatusIcon,
} from "./source-kinds";

const isMac = isMacPlatform();

export type RowAction =
  | "press"
  | "toggle"
  | "note"
  | "read"
  | "open"
  | "copy-link"
  | "tags"
  | "summary"
  | "move"
  | "rename"
  | "delete";

/** Rows drawn in full at once: more than a tall window shows. The rest wait until they are near. */
const ROWS_AT_ONCE = 24;

type WatchRow = (row: Element, onNear: () => void) => () => void;

/** Tells a row when it comes near the visible part of the list; one observer for all rows. */
export function useRowWatcher(scrollerRef: React.RefObject<HTMLElement | null>): WatchRow {
  const observerRef = React.useRef<IntersectionObserver | null>(null);
  const waitingRef = React.useRef(new Map<Element, () => void>());

  React.useEffect(
    () => () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    },
    [],
  );

  return React.useCallback(
    (row, onNear) => {
      const waiting = waitingRef.current;
      observerRef.current ??= new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) waiting.get(entry.target)?.();
          }
        },
        { root: scrollerRef.current, rootMargin: "800px 0px" },
      );
      const observer = observerRef.current;
      waiting.set(row, onNear);
      observer.observe(row);
      return () => {
        waiting.delete(row);
        observer.unobserve(row);
      };
    },
    [scrollerRef],
  );
}

export interface ItemRowProps {
  item: Item;
  index: number;
  isSelected: boolean;
  isFocusedRow: boolean;
  /** The focused row while the keyboard is in the list. */
  hasKeyboard: boolean;
  selectionMode: boolean;
  tldr: ItemTldr | undefined;
  /** Its TL;DR is being written. */
  isWriting: boolean;
  onAction: (action: RowAction, item: Item, shiftKey?: boolean) => void;
  watchRow: WatchRow;
}

/**
 * One source in the list. Memoized: moving through a long list draws the two rows that change,
 * not all of them. A row far below the view holds only its title until it comes near.
 */
export const ItemRow = React.memo(function ItemRow({
  item,
  index,
  isSelected,
  isFocusedRow,
  hasKeyboard,
  selectionMode,
  tldr,
  isWriting,
  onAction,
  watchRow,
}: ItemRowProps) {
  const rowRef = React.useRef<HTMLDivElement>(null);
  const [isFirst] = React.useState(index < ROWS_AT_ONCE);
  const [isNear, setIsNear] = React.useState(isFirst);
  const isDrawn = isNear || isFocusedRow;

  React.useEffect(() => {
    const row = rowRef.current;
    if (isNear || !row) return;
    return watchRow(row, () => setIsNear(true));
  }, [isNear, watchRow]);

  const className = cn(
    "group relative -mx-2.5 flex min-h-[52px] shrink-0 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5 transition-colors duration-100",
    isSelected
      ? "bg-marker-soft"
      : hasKeyboard
        ? "bg-accent"
        : isFocusedRow
          ? "bg-muted/70"
          : "hover:bg-muted",
  );
  const press = () => onAction("press", item);

  const content = isDrawn ? (
    <RowContent
      item={item}
      isSelected={isSelected}
      hasKeyboard={hasKeyboard}
      selectionMode={selectionMode}
      tldr={tldr}
      isWriting={isWriting}
      onAction={onAction}
    />
  ) : (
    <span className="truncate pl-11 font-serif text-[16px] font-medium leading-[22px]">
      {item.title}
    </span>
  );

  // Only the rows on screen when the list opens fade in.
  return isFirst ? (
    <motion.div
      ref={rowRef}
      data-item-id={item.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.24,
        ease: [0.16, 1, 0.3, 1],
        delay: index < 12 ? index * 0.02 : 0,
      }}
      onClick={press}
      className={className}
    >
      {content}
    </motion.div>
  ) : (
    <div ref={rowRef} data-item-id={item.id} onClick={press} className={className}>
      {content}
    </div>
  );
});

function RowContent({
  item,
  isSelected,
  hasKeyboard,
  selectionMode,
  tldr,
  isWriting,
  onAction,
}: Omit<ItemRowProps, "index" | "isFocusedRow" | "watchRow">) {
  const hasNote = Boolean(item.kind !== "note" && item.note && item.note.trim());
  const kind = getSourceKind(item.kind);
  const metaLine = tldr
    ? tldr.tldr.gist
    : researchMetaLine(
        item,
        getSourceMetaLine(item.kind, item.meta as Record<string, unknown> | null),
      );

  return (
    <>
      {hasKeyboard && (
        <span
          aria-hidden="true"
          className="absolute inset-y-2 left-0.5 w-[2px] rounded-full bg-foreground"
        />
      )}

      {selectionMode && (
        <div className="flex w-7 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => {}}
            onClick={(e) => {
              e.stopPropagation();
              onAction("toggle", item, e.shiftKey);
            }}
            aria-label={`Select ${item.title}`}
            className="size-4 cursor-pointer accent-primary"
          />
        </div>
      )}

      <SourceTile kind={kind} />

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="flex min-w-0 items-center gap-1.5">
          <TriageMark triage={item.triage} />
          <span
            className={cn(
              "truncate font-serif text-[16px] font-medium leading-[22px]",
              item.triage === "cut" ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {item.title}
          </span>
          <TagChips tags={item.tags} className="shrink-0" />
          {hasNote && (
            <span
              role="img"
              aria-label="Has a note"
              title={item.note ?? "Has a note"}
              className="inline-flex shrink-0 text-muted-foreground"
            >
              <MessageSquare className="size-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
        {metaLine && (
          <div
            className={cn(
              "truncate font-sans text-[12px] leading-[16px]",
              tldr ? "text-foreground/75" : "text-muted-foreground",
            )}
            title={tldr ? tldr.tldr.gist : undefined}
          >
            {metaLine}
          </div>
        )}
      </div>

      <div className="hidden w-24 shrink-0 text-right font-sans text-[13px] leading-[18px] text-muted-foreground @[560px]/view:block">
        {kind.name}
      </div>

      <div className="hidden w-16 shrink-0 text-right font-sans text-[12.5px] leading-[18px] text-muted-foreground tabular-nums @[440px]/view:block">
        {formatSavedDate(item.created_at)}
      </div>

      <div className="flex w-5 shrink-0 items-center justify-end">
        {isWriting ? (
          <span role="img" aria-label="Writing the TL;DR" title="Writing the TL;DR">
            <Loader2
              className="size-3.5 text-muted-foreground motion-safe:animate-spin"
              aria-hidden="true"
            />
          </span>
        ) : (
          <StatusIcon status={item.status} error={item.error} />
        )}
      </div>

      {/* Row actions: on hover, on keyboard focus, and on the keyboard-focused row */}
      <div
        className={cn(
          "flex shrink-0 items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100",
          hasKeyboard && "opacity-100",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onAction("note", item)}
          aria-label="Add or edit note"
          className="flex size-7 cursor-pointer items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          title="Note (n)"
        >
          <MessageSquare className="size-3.5" />
        </button>

        <RowMenu item={item} hasNote={hasNote} onAction={onAction} />
      </div>
    </>
  );
}

function RowMenu({
  item,
  hasNote,
  onAction,
}: Pick<ItemRowProps, "item" | "onAction"> & { hasNote: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Source menu"
          className="flex size-7 cursor-pointer items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <MoreVertical className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {opensInReader(item) && (
          <DropdownMenuItem onClick={() => onAction("read", item)}>
            <BookOpen className="size-3.5" />
            <span>Reader view</span>
            <Kbd>↵</Kbd>
          </DropdownMenuItem>
        )}

        <DropdownMenuItem onClick={() => onAction("open", item)}>
          <ExternalLink className="size-3.5" />
          <span>{item.kind === "image" ? "Open image" : "Open in browser"}</span>
          <Kbd>⇧↵ / o</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("copy-link", item)}>
          <Copy className="size-3.5" />
          <span>Copy link</span>
          <Kbd>y</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("tags", item)}>
          <Tag className="size-3.5" />
          <span>Tags</span>
          <Kbd>t</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("summary", item)}>
          <FileText className="size-3.5" />
          <span>Summary</span>
          <Kbd>u</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("move", item)}>
          <FolderIcon className="size-3.5" />
          <span>Move to group</span>
          <Kbd>m</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("rename", item)}>
          <Pencil className="size-3.5" />
          <span>Rename</span>
          <Kbd>e / F2</Kbd>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => onAction("note", item)}>
          <MessageSquare className="size-3.5" />
          <span>{hasNote ? "Edit note" : "Add note"}</span>
          <Kbd>n</Kbd>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem onClick={() => onAction("delete", item)} variant="destructive">
          <Trash2 className="size-3.5" />
          <span>Delete</span>
          <Kbd>{isMac ? "⌦" : "Del"}</Kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
