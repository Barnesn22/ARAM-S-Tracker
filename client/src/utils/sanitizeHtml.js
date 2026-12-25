const BLOCKED_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "template",
]);

const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster"]);

/**
 * Sanitize third-party tooltip HTML (e.g. Riot DataDragon / CommunityDragon)
 * while preserving safe formatting and Riot custom inline tags (<stats>, <attention>, etc.).
 */
export function sanitizeTooltipHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        child.remove();
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (name.startsWith("on") || name === "style" || name === "srcdoc") {
          child.removeAttribute(attr.name);
        } else if (
          URL_ATTRS.has(name) &&
          (value.startsWith("javascript:") || value.startsWith("vbscript:") || value.startsWith("data:"))
        ) {
          child.removeAttribute(attr.name);
        }
      }

      walk(child);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
