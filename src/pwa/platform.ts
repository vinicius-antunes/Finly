// F7/F8 (facelift do celular): identifica o sistema do aparelho, só localmente,
// para aplicar o visual de cada um (vidro no iPhone/iPad, Material no Android).
// O resultado vai em <html data-platform="ios|android|other">; o CSS decide o resto.
export type Platform = "ios" | "android" | "other";

export function detectPlatform(nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): Platform {
  const ua = nav.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  if (/iPad|iPhone|iPod/.test(ua)) return "ios";
  // iPadOS se apresenta como Mac; a diferença é ter toque.
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1) return "ios";
  return "other";
}

export function applyPlatform(root: HTMLElement = document.documentElement): Platform {
  const platform = detectPlatform();
  root.dataset.platform = platform;
  return platform;
}
