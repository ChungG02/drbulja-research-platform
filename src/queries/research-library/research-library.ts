import { getEmDashCollection } from "emdash";
/** Home must expose every published item; follow cursors instead of assuming one page. */
export async function loadResearchLibrary(
  collection: "posts" | "products" | "services",
  locale: string,
) {
  const first = await getEmDashCollection(collection, {
    locale,
    limit: 100,
    orderBy:
      collection === "services"
        ? { created_at: "desc" }
        : { publication_date: "desc" },
  });
  if (first.error) return { ...first, cacheHints: [first.cacheHint] };
  const entries = [...first.entries];
  const hints = [first.cacheHint];
  let cursor = first.nextCursor;
  const seen = new Set<string>();
  while (cursor) {
    if (seen.has(cursor)) throw new Error("Repeated archive cursor");
    seen.add(cursor);
    const r = await getEmDashCollection(collection, {
      locale,
      limit: 100,
      cursor,
      orderBy:
        collection === "services"
          ? { created_at: "desc" }
          : { publication_date: "desc" },
    });
    if (r.error) return { ...r, entries: [], cacheHints: hints };
    entries.push(...r.entries);
    hints.push(r.cacheHint);
    cursor = r.nextCursor;
  }
  return { ...first, entries, nextCursor: undefined, cacheHints: hints };
}
