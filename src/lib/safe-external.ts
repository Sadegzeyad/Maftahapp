import { sanitizeExternalUrl } from "@/lib/security/p2-guards";

/**
 * Safely opens an external URL in a new tab using a temporary anchor element
 * with `rel="noopener noreferrer"` instead of `window.open()`.
 * Returns true if the URL was valid and triggered.
 */
export function openSafeExternalUrl(rawUrl: string | null | undefined): boolean {
  if (typeof document === "undefined") return false;
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return false;

  const a = document.createElement("a");
  a.href = safeUrl;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}
