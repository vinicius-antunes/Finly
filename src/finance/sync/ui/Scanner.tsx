import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { readPairingCode } from "../codes";

const SIDE = 720, PAUSE = 150;

function cameraMessage(cause: unknown) {
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError") return "A câmera está bloqueada para o Finly. Libere nas permissões do navegador ou digite o código.";
  if (name === "NotFoundError") return "Nenhuma câmera encontrada neste aparelho. Digite o código.";
  return "Não foi possível abrir a câmera. Digite o código.";
}

/** Reads the QR code inside the Finly. The images stay in memory and are never saved or sent. */
export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const deliver = useRef(onCode);
  deliver.current = onCode;
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("Aponte para o QR code do outro aparelho.");
  useEffect(() => {
    let active = true, timer = 0, stream: MediaStream | undefined;
    void (async () => {
      try {
        const [{ decodeQR }, opened] = await Promise.all([
          import("qr/decode.js"),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 } } })
            .then(result => (stream = result)),
        ]);
        const view = video.current;
        if (!active || !view) { opened.getTracks().forEach(track => track.stop()); return; }
        view.srcObject = opened;
        await view.play();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        const look = () => {
          if (!active) return;
          const scale = Math.min(1, SIDE / Math.max(view.videoWidth, view.videoHeight));
          canvas.width = Math.round(view.videoWidth * scale);
          canvas.height = Math.round(view.videoHeight * scale);
          if (canvas.width && canvas.height) {
            context.drawImage(view, 0, 0, canvas.width, canvas.height);
            let text: string | undefined;
            try {
              text = decodeQR(context.getImageData(0, 0, canvas.width, canvas.height));
            } catch { /* No QR code in this frame. */ }
            const code = text === undefined ? undefined : readPairingCode(text);
            if (code) return deliver.current(code);
            if (text !== undefined) setMessage("Este QR code não é do Finly.");
          }
          timer = window.setTimeout(look, PAUSE);
        };
        look();
      } catch (cause) {
        if (active) { setFailed(true); setMessage(cameraMessage(cause)); }
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, []);
  return (
    <div className="sync-scanner">
      <video ref={video} hidden={failed} muted playsInline aria-label="Imagem da câmera" />
      <p role="status">{message}</p>
      <Button variant="outline" onClick={onClose}>Fechar câmera</Button>
    </div>
  );
}
