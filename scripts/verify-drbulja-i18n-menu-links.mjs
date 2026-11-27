import { readFileSync } from "node:fs";
const seed = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));
const locales = ["fr", "de", "es", "ja", "ko", "zh"];
const errors = [];
for (const locale of locales) {
  const menus = seed.menus.filter((menu) => menu.locale === locale);
  if (menus.length !== 2) errors.push(locale + ": expected primary and footer menu");
  const footer = menus.find((menu) => menu.name === "footer");
  const terms = footer?.items.find((item) => item.translationOf === "menu-item:footer:1:en");
  if (!terms || terms.type !== "page" || terms.ref !== `wp-9-${locale}`) {
    errors.push(locale + "/footer: missing linked Terms & Conditions translation");
  }
  const categories = seed.taxonomies.find((tax) => tax.name === "category" && tax.locale === locale);
  for (const menu of menus) {
    for (const item of menu.items) {
      if (item.type === "page") {
        const target = seed.content.pages.find((page) => page.id === item.ref && page.locale === locale && page.status === "published");
        if (!target) errors.push(locale + "/" + menu.name + ": dangling or cross-language Page " + item.ref);
      } else if (item.type === "custom" && item.url.startsWith("/category/")) {
        const slug = item.url.split("/").filter(Boolean)[1];
        if (!categories?.terms.some((term) => term.slug === slug)) {
          errors.push(locale + "/" + menu.name + ": missing translated category " + slug);
        }
      } else if (item.type === "custom" && item.url.startsWith("/") && !["/", "/services", "/products"].includes(item.url)) {
        errors.push(locale + "/" + menu.name + ": unknown site route " + item.url);
      }
    }
  }
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("PASS: exposed localized menus have valid same-locale Page/category destinations across FR/DE/ES/JA/KO/ZH");
  console.log("PASS: all six footer menus link to the published localized Terms & Conditions Page.");
}
