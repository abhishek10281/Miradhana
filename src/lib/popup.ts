const POPUP = { width: 500, height: 660 };

/**
 * A small window in the middle of this one, or null on a phone or when the
 * browser blocks it; the caller then uses the same tab. It has to open within
 * the click, so a caller that doesn't know the address yet opens it empty.
 */
export function openPopup(name: string, address = ""): Window | null {
  if (window.matchMedia("(max-width: 700px), (pointer: coarse)").matches) return null;
  const left = Math.round(window.screenX + (window.outerWidth - POPUP.width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - POPUP.height) / 2);
  return window.open(address, name, `popup,width=${POPUP.width},height=${POPUP.height},left=${left},top=${top}`);
}
