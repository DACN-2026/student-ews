/** Marks what stays usable while changes are unsaved: the form being saved and its messages. */
export const UNSAVED_ALLOWED = "data-unsaved-allowed";
/** Marks what is dimmed meanwhile. */
export const UNSAVED_LOCKED = "data-unsaved-locked";

const allowed = `[${UNSAVED_ALLOWED}]`;

/** A click is refused outside the allowed areas, and on any link that leads away from the page. */
export function blocksClick(target: Element) {
  const link = target.closest("a[href]");
  if (link && !link.getAttribute("href")?.startsWith("#")) return true;
  return !target.closest(allowed);
}

/** Dims everything beside the area and its ancestors. Returns the function that undoes it. */
export function dimOutside(area: Element) {
  const dimmed: Element[] = [];
  for (let node = area; node.parentElement && node.tagName !== "BODY"; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node || sibling.matches(allowed) || sibling.querySelector(allowed)) continue;
      sibling.setAttribute(UNSAVED_LOCKED, "");
      dimmed.push(sibling);
    }
  }
  return () => dimmed.forEach((element) => element.removeAttribute(UNSAVED_LOCKED));
}
