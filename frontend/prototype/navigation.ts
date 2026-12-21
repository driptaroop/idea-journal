import { useEffect, useState, useRef } from "react";
import type { Idea, Finding } from "./data";

type View =
  | { page: "home" }
  | { page: "browse" }
  | { page: "about" }
  | { page: "trash" }
  | { page: "compare" }
  | { page: "detail"; item: Idea }
  | { page: "missing" };
type Entry = {
  parent?: View["page"];
  y?: number;
  feedY?: number;
  source?: Finding;
  focusId?: string;
};
export function ideaLink(id: string) {
  return new URL("/ideas/" + encodeURIComponent(id), location.origin).href;
}
function route(ideas: Idea[]): View {
  const match = location.pathname.match(/^\/ideas\/([^/]+)\/?$/);
  if (match) {
    const item = ideas.find((i) => encodeURIComponent(i.id) === match[1]);
    return item ? { page: "detail", item } : { page: "missing" };
  }
  if (location.pathname === "/compare")
    return comparisonIds(ideas).length >= 2
      ? { page: "compare" }
      : { page: "missing" };
  if (location.pathname === "/trash") return { page: "trash" };
  if (location.pathname === "/about") return { page: "about" };
  const params = new URLSearchParams(location.search);
  if (
    location.pathname === "/browse" ||
    params.has("variant") ||
    params.get("view") === "library" ||
    params.get("view") === "changes"
  )
    return { page: "browse" };
  return { page: "home" };
}
export function comparisonIds(ideas: Idea[]) {
  const ids = new URLSearchParams(location.search).getAll("id");
  return [...new Set(ids)]
    .filter((id) => ideas.some((i) => i.id === id))
    .slice(0, 4);
}

function address(view: View, ids: string[], library: boolean) {
  const url = new URL("/", location.origin);
  const variant = new URLSearchParams(location.search).get("variant");
  if (variant && view.page !== "home") url.searchParams.set("variant", variant);
  if (view.page === "detail")
    url.pathname = "/ideas/" + encodeURIComponent(view.item.id);
  if (view.page === "compare") {
    url.pathname = "/compare";
    for (const id of ids) url.searchParams.append("id", id);
  }
  if (view.page === "browse" || view.page === "about" || view.page === "trash")
    url.pathname = "/" + view.page;
  if (view.page === "browse" && !library)
    url.searchParams.set("view", "changes");
  return url;
}

function restore(entry: Entry) {
  requestAnimationFrame(() => {
    window.scrollTo(0, entry.y ?? 0);
    const feed = document.querySelector(".feed");
    if (feed) feed.scrollTop = entry.feedY ?? 0;
    const focused =
      entry.focusId &&
      document.querySelector<HTMLElement>(
        '[data-update="' + CSS.escape(entry.focusId) + '"]',
      );
    (focused || document.querySelector<HTMLElement>("main"))?.focus({
      preventScroll: true,
    });
  });
}

export function useNavigation(
  ideas: Idea[],
  chosen: string[],
  library: boolean,
  onRestore: (source?: Finding) => void,
  onVisit: (item: Idea) => void,
  onCompare: (ids: string[]) => void,
) {
  const [view, setView] = useState<View>(() => route(ideas));
  const parent: Entry["parent"] = history.state?.parent;
  // Acknowledgement belongs to a visit. Subsequent storage events must stay unread.
  useEffect(() => {
    history.scrollRestoration = "manual";
    if (view.page === "detail") onVisit(view.item);
    if (history.state?.source) onRestore(history.state.source);
    return () => {
      history.scrollRestoration = "auto";
    };
  }, []);
  useEffect(() => {
    document.title =
      (view.page === "detail"
        ? view.item.title
        : view.page === "compare"
          ? "Compare ideas"
          : view.page === "missing"
            ? "Idea unavailable"
            : view.page === "trash"
              ? "Trash"
              : view.page === "about"
                ? "About"
                : view.page === "browse"
                  ? "Browse"
                  : "Home") + " · Idea Journal";
    if (
      (view.page === "compare" && chosen.length >= 2) ||
      view.page === "browse"
    )
      history.replaceState(history.state, "", address(view, chosen, library));
  }, [view, chosen, library]);
  useEffect(() => {
    function pop(e: PopStateEvent) {
      const entry: Entry = e.state || {};
      onRestore(entry.source);
      if (entry.source || historySource.current) {
        historySource.current = !!entry.source;
        return;
      }
      const next = route(ideas);
      if (next.page === "compare") onCompare(comparisonIds(ideas));
      if (next.page === "detail") onVisit(next.item);
      else setView(next);
      restore(entry);
    }
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  });
  const historySource = useRef(!!history.state?.source);
  function inspect(item: Finding) {
    history.pushState({ ...history.state, source: item }, "", location.href);
    historySource.current = true;
    onRestore(item);
  }
  function go(next: View, ids = chosen) {
    const focusId = (document.activeElement as HTMLElement)?.dataset.update;
    history.replaceState(
      {
        ...history.state,
        y: window.scrollY,
        feedY: document.querySelector(".feed")?.scrollTop,
        focusId,
      },
      "",
    );
    history.pushState({ parent: view.page }, "", address(next, ids, library));
    setView(next);
    restore({});
  }
  function toBrowse() {
    history.replaceState(null, "", address({ page: "browse" }, [], library));
    setView({ page: "browse" });
    restore({});
  }
  function back() {
    if (parent) history.back();
    else toBrowse();
  }
  return { view, setView, go, back, parent, toBrowse, inspect };
}
