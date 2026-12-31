import * as React from "react";
import type { Highlight } from "@sourcefold/core";
import { getHighlights } from "@/lib/api";
import { onRefresh } from "@/lib/refresh";
import { reuseUnchanged } from "@/lib/stable";
import { errorMessage } from "@/lib/utils";

const NO_HIGHLIGHTS: Highlight[] = [];

export interface GroupHighlights {
  highlights: Highlight[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** The highlights of the sources directly in a group; reloads on the app's refresh events. */
export function useGroupHighlights(folderId: string | null): GroupHighlights {
  const [state, setState] = React.useState<{
    folderId: string | null;
    highlights: Highlight[];
    error: string | null;
    loaded: boolean;
  }>({ folderId: null, highlights: [], error: null, loaded: false });
  const requestRef = React.useRef(0);

  const refresh = React.useCallback(async () => {
    const requestId = ++requestRef.current;
    if (!folderId) {
      setState({ folderId: null, highlights: [], error: null, loaded: true });
      return;
    }
    try {
      const data = await getHighlights({ folderId });
      if (requestId !== requestRef.current) return;
      setState((prev) => ({
        folderId,
        highlights: reuseUnchanged(prev.highlights, data),
        error: null,
        loaded: true,
      }));
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setState((prev) => ({
        folderId,
        highlights: prev.folderId === folderId ? prev.highlights : [],
        error: errorMessage(err, "Couldn't load highlights."),
        loaded: true,
      }));
    }
  }, [folderId]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    const reload = () => void refresh();
    const offRefresh = onRefresh(["highlights", "items"], reload);
    window.addEventListener("sourcefold:auth-changed", reload);
    return () => {
      offRefresh();
      window.removeEventListener("sourcefold:auth-changed", reload);
    };
  }, [refresh]);

  const current = state.folderId === folderId;
  const highlights = current ? state.highlights : NO_HIGHLIGHTS;
  return {
    highlights,
    loading: !current || !state.loaded,
    error: current ? state.error : null,
    refresh,
  };
}
