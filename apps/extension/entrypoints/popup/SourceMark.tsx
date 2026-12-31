import React, { useState, type Ref } from "react";
import {
  BookOpen,
  ChevronsUp,
  Cloud,
  FileText,
  Globe,
  MessageSquareText,
  MessagesSquare,
  MonitorPlay,
  Newspaper,
  type LucideIcon,
} from "lucide-react";
import type { PageKind } from "../../lib/page-kind";

const ICONS: Record<PageKind, LucideIcon> = {
  grokipedia: BookOpen,
  substack: Newspaper,
  x: MessageSquareText,
  youtube: MonitorPlay,
  web: Globe,
  reddit: MessagesSquare,
  pdf: FileText,
  hackernews: ChevronsUp,
  bluesky: Cloud,
};

interface PageTileProps {
  kind: PageKind | null;
  /** The site's own icon. The source type's icon stands in when there is none or it won't load. */
  favicon?: string;
  ref?: Ref<HTMLSpanElement>;
}

/** The open page as a tile. After a save it flies into the group it was saved to. */
export function PageTile({ kind, favicon, ref }: PageTileProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const Icon = kind ? ICONS[kind] : Globe;
  return (
    <span className="page-tile" ref={ref} aria-hidden="true">
      {favicon && favicon !== broken ? (
        <img src={favicon} alt="" width={24} height={24} onError={() => setBroken(favicon)} />
      ) : (
        <Icon size={20} />
      )}
    </span>
  );
}
