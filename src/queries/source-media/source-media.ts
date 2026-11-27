import manifest from "../../../source-media-manifest.json";
import fallbackData from "../_shared/source-media-fallbacks.generated.json";
/**
 * Source-archive media fallback, matched by canonical seed filename/block key.
 * CMS media wins. Only initial imports can receive missing source images;
 * later editorial updates use CMS data exclusively. Text/schema are untouched.
 */
const files = manifest as Record<string, Record<string, unknown>>;
interface SourceMediaFallbackIndex {
  defaultLocale: string;
  sources: Record<
    string,
    Record<string, Record<string, Record<string, unknown>>>
  >;
}
const fallbackIndex = fallbackData as SourceMediaFallbackIndex;
type MediaResolver = (image: unknown, origin?: string) => string | undefined;
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function patch(
  live: unknown,
  source: unknown,
  origin: string,
  resolveLocalMedia: MediaResolver,
): unknown {
  if (object(source) && object(source.$media)) {
    if (live) {
      if (object(live) && (!live.provider || live.provider === "local")) {
        const href = resolveLocalMedia(
          { ...live, id: live.id ?? live._ref, src: live.src ?? live.url },
          origin,
        );
        if (href)
          return live._ref ? { ...live, url: href } : { ...live, src: href };
      }
      return live;
    }
    const file = files[String(source.$media.filename)];
    return file
      ? {
          ...file,
          src: new URL(String(file.src), origin).toString(),
          alt: source.$media.alt,
        }
      : live;
  }
  if (Array.isArray(source) && Array.isArray(live)) {
    const byKey = new Map(source.filter(object).map((b) => [b._key, b]));
    const result = live.map((v, i) =>
      patch(
        v,
        object(v) && v._key ? byKey.get(v._key) : source[i],
        origin,
        resolveLocalMedia,
      ),
    );
    for (const key of Reflect.ownKeys(live)) {
      const desc = Object.getOwnPropertyDescriptor(live, key);
      if (key !== "length" && desc && !desc.enumerable)
        Object.defineProperty(result, key, desc);
    }
    return result;
  }
  if (object(live) && object(source)) {
    const next = { ...live };
    for (const key of Object.keys(live))
      if (key in source)
        next[key] = patch(live[key], source[key], origin, resolveLocalMedia);
    if (source._type === "image" && object(next.asset) && "id" in next.asset) {
      const media = next.asset;
      next.asset = { _ref: media.id, url: media.src, provider: media.provider };
    }
    return next;
  }
  return live;
}
export function restoreSeedMedia<
  T extends {
    id: string;
    data: { createdAt: Date; updatedAt: Date; locale?: string };
  },
>(
  entry: T,
  collection: string,
  origin: string,
  resolveLocalMedia: MediaResolver,
): T {
  const age = entry.data.updatedAt.getTime() - entry.data.createdAt.getTime();
  if (age > 1000 || age < 0) return entry;
  const slug = entry.id.split("/").filter(Boolean).at(-1);
  const locale = entry.data.locale ?? fallbackIndex.defaultLocale;
  const original = slug
    ? (fallbackIndex.sources[collection]?.[locale]?.[slug] ??
      fallbackIndex.sources[collection]?.[fallbackIndex.defaultLocale]?.[slug])
    : undefined;
  return original
    ? {
        ...entry,
        data: patch(
          entry.data,
          original,
          origin,
          resolveLocalMedia,
        ) as T["data"],
      }
    : entry;
}
