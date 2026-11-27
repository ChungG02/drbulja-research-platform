/** Minimal types for the exact sanitize-html API used by ScientificHtml. */
declare module "sanitize-html" {
  interface Options {
    allowedTags?: string[];
    allowedAttributes?: Record<string, string[]>;
    allowedSchemes?: string[];
    disallowedTagsMode?: "discard" | "escape" | "recursiveEscape";
  }
  interface Sanitizer {
    (html: string, options?: Options): string;
    defaults: { allowedTags: string[] };
  }
  const sanitizeHtml: Sanitizer;
  export default sanitizeHtml;
}
