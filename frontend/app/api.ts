import { QueryClient, useQuery } from "@tanstack/react-query";
import createClient from "openapi-fetch";
import { randomUUID } from "../shared/uuid";
import type {
  components,
  paths,
  operations,
} from "../../build/contract/client";

export type Model = components["schemas"];
export type Idea = Model["Idea"];
export type Summary = Model["IdeaSummary"];
export type Filters = NonNullable<
  operations["listIdeas"]["parameters"]["query"]
>;
export type Source = { url?: string; quote?: string; name?: string };
export const statuses: Model["Status"][] = [
  "initial",
  "exploring",
  "shortlisted",
  "committed",
  "built",
  "shelved",
  "rejected",
];
export const priorities: Model["Priority"][] = [
  "low",
  "medium",
  "high",
  "urgent",
];
export const purposes: Model["Purpose"][] = [
  "business",
  "personal",
  "learning",
  "community",
];
export const queries = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
export const api = createClient<paths>({ baseUrl: "/api/v1" });
export function session(info?: Model["Session"]) {
  if (!info) queries.clear();
  queries.setQueryData(["session"], info ?? null);
}
api.use({
  onRequest({ request }) {
    const owner = queries.getQueryData<Model["Session"]>(["session"]);
    if (owner && request.method !== "GET")
      request.headers.set("X-CSRF-Token", owner.csrfToken);
  },
  onResponse({ response, request }) {
    if (
      response.status === 401 &&
      !(
        request.method === "POST" &&
        new URL(request.url).pathname === "/api/v1/session"
      ) &&
      queries.getQueryData(["session"])
    )
      session();
  },
});
export async function result<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await promise;
  if (!response.ok)
    throw new Error(
      (error as Model["Problem"])?.detail || "Could not complete the request.",
    );
  return data as T;
}
export function useIdeas(filters: Filters) {
  const query =
    filters.reviewDue === undefined
      ? filters
      : {
          ...filters,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
  return useQuery({
    queryKey: ["library", query],
    queryFn: () => result(api.GET("/ideas", { params: { query } })),
  });
}
export function useTags() {
  return useQuery({
    queryKey: ["tags"],
    queryFn: async () => {
      const tags: Model["Tag"][] = [];
      for (let page = 1; ; page++) {
        const batch = await result(
          api.GET("/tags", { params: { query: { page, size: 100 } } }),
        );
        tags.push(...batch.items);
        if (tags.length >= batch.total || !batch.items.length) return tags;
      }
    },
  });
}
export function refresh() {
  for (const key of [
    "library",
    "idea",
    "history",
    "tags",
    "templates",
    "alternatives",
    "activity",
    "timeline",
    "updates",
    "summary",
    "compare",
    "views",
    "spotlight",
  ])
    void queries.invalidateQueries({ queryKey: [key] });
}
export function revision(n: number) {
  return { "If-Match": '"' + n + '"' };
}
export function newKey() {
  return { "Idempotency-Key": randomUUID() };
}
