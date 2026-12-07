/**
 * Discourages casual saving of app photos and videos (2026-12-07, owner request).
 *
 * - CSS (styles.css, `[data-media-protect]`) turns off the iOS long-press menu
 *   ("Save to Photos", "Copy Subject"), image dragging and selection.
 * - This listener blocks the desktop right-click menu and drag on media.
 *
 * It cannot stop screenshots or someone reading the network traffic; it only
 * removes the easy one-tap ways to download. Admin pages are left untouched.
 */
const PROTECTED_SELECTOR = "img, video, picture, svg image, [data-protect-media]";

export function isProtectedMediaTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const el = target as Element;
  if (el.closest("[data-allow-media-save]")) return false;
  return el.closest(PROTECTED_SELECTOR) !== null;
}

export function shouldProtectMedia(pathname: string): boolean {
  return !(pathname === "/admin" || pathname.startsWith("/admin/"));
}

export function installMediaProtection(doc: Document = document): () => void {
  const root = doc.documentElement;
  root.setAttribute("data-media-protect", "");
  const block = (event: Event) => {
    if (isProtectedMediaTarget(event.target)) event.preventDefault();
  };
  doc.addEventListener("contextmenu", block, { capture: true });
  doc.addEventListener("dragstart", block, { capture: true });
  return () => {
    root.removeAttribute("data-media-protect");
    doc.removeEventListener("contextmenu", block, { capture: true });
    doc.removeEventListener("dragstart", block, { capture: true });
  };
}
