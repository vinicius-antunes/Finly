import { standalone } from "./register";
// F5 (facelift do celular): o Finly instalado se comporta como app, sem zoom.
// Em qualquer modo: touch-action: manipulation (sem zoom no duplo toque) e campos
// de 16 px no toque (sem o zoom automático do iPhone ao focar), no CSS.
// Só no app instalado (tela cheia): a viewport ganha maximum-scale=1 e
// user-scalable=no (Android) e a pinça é bloqueada pelos eventos gesture*, que
// existem só no WebKit do iOS (o Safari ignora user-scalable=no). No navegador
// comum o zoom continua disponível, para quem precisa ampliar o texto.

const LOCKED = "width=device-width, initial-scale=1.0, maximum-scale=1, user-scalable=no";

export function preventPinchZoom() {
  if (!standalone()) return false;
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", LOCKED);
  const block = (event: Event) => event.preventDefault();
  for (const name of ["gesturestart", "gesturechange", "gestureend"])
    document.addEventListener(name, block, { passive: false });
  return true;
}
