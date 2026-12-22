/** Phones and tablets read the QR code. A computer has no camera to point, so it types the code. */
export const isPhone = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

/** Name shown in the list of devices. It travels encrypted, like the data. */
export function deviceName() {
  const agent = navigator.userAgent;
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(agent)) return "Celular Android";
  if (/Windows/.test(agent)) return "PC com Windows";
  if (/Macintosh/.test(agent)) return "Mac";
  return isPhone() ? "Celular" : "Computador";
}
