import type { MediaValue, PortableTextBlock } from "emdash";
export interface ArchiveItem {
  title: string;
  href: string;
  excerpt?: string | null;
  image?: MediaValue | string | null;
  date?: string;
  terms?: { label: string; href: string }[];
  patent?: {
    filed?: string;
    filedYear?: string;
    recordType?: "application" | "grant";
    publicationNumber?: string;
    patentNumber?: string;
  };
}
export interface ProfileData {
  title: string;
  excerpt?: string | null;
  image?: MediaValue | string | null;
  content: PortableTextBlock[];
  href: string;
}
/** Presentation fallback uses the first real image already owned by the entry. */
export function firstContentImage(
  blocks: PortableTextBlock[] = [],
): MediaValue | string | null {
  return contentImageAt(blocks, 0);
}

/** Select a real source image from an entry without inventing replacement art. */
export function contentImageAt(
  blocks: PortableTextBlock[] = [],
  index = 0,
): MediaValue | string | null {
  const block = blocks.filter((b) => b._type === "image")[index] as
    | {
        asset?: { _ref?: string; url?: string; id?: string; alt?: string };
        alt?: string;
        width?: number;
        height?: number;
      }
    | undefined;
  const asset = block?.asset;
  if (!asset) return null;
  return {
    id: asset.id ?? asset._ref ?? "",
    src: asset.url,
    alt: block.alt ?? asset.alt,
    width: block.width,
    height: block.height,
  };
}
