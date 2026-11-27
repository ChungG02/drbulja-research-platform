#!/usr/bin/env python3
"""Regenerate public permalink mapping and retire incompatible CMS redirects.

Only permalink paths are migrated. This script leaves collection entries, IDs,
content, taxonomy, media, SEO, and publication state unchanged.

Usage: python3 scripts/sync-wordpress-permalinks.py wordpress.xml
"""

import argparse
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlparse
from xml.etree import ElementTree

PROJECT = Path(__file__).resolve().parents[1]
SEED = PROJECT / "seed" / "seed.json"
MAPPING = PROJECT / "src" / "site" / "config" / "wordpress-permalinks.json"
WP_NS = "{http://wordpress.org/export/1.2/}"


def read_wordpress_export(path: Path) -> dict[str, str]:
    # The provided export contains a few illegal XML control bytes embedded in
    # CDATA. Remove only those non-printing bytes in memory, leaving its text
    # and permalink records intact.
    original = path.read_bytes()
    clean = re.sub(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]", b"", original)
    root = ElementTree.fromstring(clean)
    source_paths = {}
    for item in root.findall("./channel/item"):
        post_id = (item.findtext(f"{WP_NS}post_id") or "").strip()
        original_link = (item.findtext("link") or "").strip()
        if not post_id or not original_link:
            continue
        parsed = urlparse(original_link)
        if parsed.hostname not in {"drbulja.com", "www.drbulja.com"}:
            raise ValueError(f"Unexpected WordPress domain for {post_id}: {original_link}")
        if parsed.query:
            # Published content on this migration uses path permalinks. Do not
            # quietly turn a query-based or draft URL into a guessed path.
            continue
        source_paths[post_id] = parsed.path
    return source_paths


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xml", type=Path, help="Original WordPress WXR/XML export")
    args = parser.parse_args()
    source_paths = read_wordpress_export(args.xml)
    seed = json.loads(SEED.read_text(encoding="utf-8"))
    mappings: dict[str, dict[str, str]] = {}
    reverse_routes: dict[str, str] = {}
    for collection in ("pages", "posts", "products", "services"):
        entries = seed["content"].get(collection, [])
        mapping = {}
        for entry in entries:
            entry_id = entry["id"]
            if not entry_id.startswith("wp-"):
                continue  # Site-specific Home/About pages are not WXR entries.
            post_id = entry_id.removeprefix("wp-")
            slug = entry["slug"]
            path = source_paths.get(post_id)
            if not path or not path.startswith("/") or not path.endswith("/"):
                raise ValueError(f"Missing clean source permalink: {collection} {entry_id}")
            if path in reverse_routes:
                raise ValueError(f"Duplicated public path {path}: {reverse_routes[path]} and {entry_id}")
            reverse_routes[path] = entry_id
            mapping[slug] = path
        mappings[collection] = dict(sorted(mapping.items()))

    # EmDash's rendering route still lives at /posts/{slug}; Astro rewrites
    # original permalinks to it without changing the browser URL. Keeping a
    # CMS-level /posts -> original 301 would loop during that internal rewrite.
    # The Worker handles the public 301 redirects *before* EmDash; keep only
    # redirects unrelated to this migration in the seed.
    migration_sources = set(reverse_routes)
    for collection in ("pages", "posts", "products", "services"):
        migration_sources.update(
            f"/{collection}/{slug}/" for slug in mappings[collection]
        )
        migration_sources.update(
            f"/{collection}/{slug}" for slug in mappings[collection]
        )
    redirects = [
        record for record in seed.get("redirects", [])
        if record["source"] not in migration_sources
    ]
    sources = [record["source"] for record in redirects]
    if len(sources) != len(set(sources)):
        raise ValueError("Duplicate redirect source")
    if any(record["source"] == record["destination"] for record in redirects):
        raise ValueError("Self redirect")

    seed["redirects"] = redirects
    MAPPING.write_text(json.dumps(mappings, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SEED.write_text(json.dumps(seed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("WordPress permalinks:", {name: len(value) for name, value in mappings.items()})
    print("Unrelated CMS redirects preserved:", len(redirects))
    print("WordPress redirects are implemented in Astro and the Cloudflare Worker.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
