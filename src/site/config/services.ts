import type { PortableTextBlock } from "emdash";

export interface ServiceDetailSection {
  id: string;
  title: string;
  body: PortableTextBlock[];
  highlights?: string[];
}

function isFeatureIcon(block: PortableTextBlock) {
  const image = block as {
    _type?: string;
    alt?: string;
    width?: number;
    height?: number;
  };
  if (image._type !== "image") return false;

  const alt = image.alt?.trim().toLowerCase();
  const isSmallSquareAsset =
    typeof image.width === "number" &&
    typeof image.height === "number" &&
    image.width <= 128 &&
    image.height <= 128;
  return alt === "design-icon" || isSmallSquareAsset;
}

function isLinkedResourceImage(block: PortableTextBlock) {
  const image = block as {
    _type?: string;
    link?: { href?: string };
  };
  return image._type === "image" && Boolean(image.link?.href);
}

function prepareSupplementalSection(section: ServiceDetailSection) {
  const highlights = section.body.flatMap((block) =>
    block._type === "block"
      ? ((block as { children?: { text?: string }[] }).children ?? [])
          .map((child) => child.text?.trim() ?? "")
          .filter(Boolean)
      : [],
  );
  return { ...section, highlights };
}

/** Shape the Service entry's editorial blocks without changing their CMS content. */
export function prepareServiceDetail(content: PortableTextBlock[]) {
  const sections: ServiceDetailSection[] = [];
  for (const block of content) {
    const item = block as {
      _type?: string;
      style?: string;
      children?: { text?: string }[];
      html?: string;
    };
    const htmlHeading = item.html?.match(/^<h2 id="([^"]+)">([^<]+)<\/h2>$/i);
    const title =
      item._type === "block" && item.style === "h2"
        ? item.children?.map((child) => child.text ?? "").join("").trim()
        : htmlHeading?.[2];
    if (title) {
      sections.push({
        id: htmlHeading?.[1] ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        title,
        body: [],
      });
    } else {
      sections.at(-1)?.body.push(block);
    }
  }

  // The seeded service detail model consistently orders sections as
  // Overview / Design type / Main features / optional supplemental sections.
  // Their translated headings change, but their editorial order does not.
  const visible = sections.filter((section) => section.body.length > 0);
  const [overview, design, mainFeatures, ...supplemental] = visible;
  const primaryImage = design?.body.find((block) => block._type === "image");
  const designBody = design?.body.filter((block) => block !== primaryImage) ?? [];
  const featureItems: { image?: PortableTextBlock; body: PortableTextBlock[] }[] = [];
  const supportingMedia: PortableTextBlock[] = [];
  let reachedSupportingMedia = false;
  for (const block of mainFeatures?.body ?? []) {
    if (block._type === "image" && !isFeatureIcon(block)) {
      reachedSupportingMedia = true;
      supportingMedia.push(block);
    } else if (reachedSupportingMedia) {
      supportingMedia.push(block);
    } else if (block._type === "image") {
      featureItems.push({ image: block, body: [] });
    } else if (featureItems.length) {
      featureItems.at(-1)!.body.push(block);
    } else {
      featureItems.push({ body: [block] });
    }
  }
  const resourcesIndex = supplemental.findIndex(
    (section) =>
      section.body.length > 0 && section.body.every(isLinkedResourceImage),
  );
  const resources = resourcesIndex >= 0 ? supplemental[resourcesIndex] : undefined;
  const beforeResources = resourcesIndex >= 0
    ? supplemental.slice(0, resourcesIndex)
    : supplemental;
  const afterResources = resourcesIndex >= 0
    ? supplemental.slice(resourcesIndex + 1)
    : [];
  return {
    overview,
    design,
    designBody,
    primaryImage,
    mainFeatures,
    featureItems,
    supportingMedia,
    additional: beforeResources.map(prepareSupplementalSection),
    resources,
    afterResources: afterResources.map(prepareSupplementalSection),
  };
}
