import { useEffect, useMemo, useRef, useState } from "react";
import encodeQR from "qr";
import { Button } from "@/components/ui/button";
import { pairingQr } from "../codes";
import type { Offer } from "../session";
import { isPhone } from "./device";

const CHECK = 4_000;

function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const rows = encodeQR(text, "raw", { ecc: "medium", border: 4 });
    return { size: rows.length, path: rows.map((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : "").join("")).join("") };
  }, [text]);
  return (
    <svg className="sync-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code para conectar outro aparelho" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** Shows the connection code until it is used, expires or is closed. */
export function OfferPanel({ offer, waiting, onUsed, onRenew, onClose }: {
  offer: Offer & { newer: boolean };
  waiting: () => Promise<boolean>;
  onUsed: () => void;
  onRenew: () => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((offer.expiresAt - now) / 1000));
  const expired = left === 0;
  const [phone] = useState(isPhone);
  const qr = <QrCode text={pairingQr(offer.code)} />;
  const typed = <p className="sync-code" data-sync="pairing-code">{offer.code}</p>;
  const actions = useRef({ waiting, onUsed });
  actions.current = { waiting, onUsed };
  useEffect(() => {
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [offer]);
  useEffect(() => {
    if (expired) return;
    let active = true, timer = 0;
    const check = async () => {
      // A lost answer is not a used code: only a clear "no longer waiting" closes the panel.
      const still = document.hidden ? true : await actions.current.waiting().catch(() => true);
      if (!active) return;
      if (!still && Date.now() < offer.expiresAt) return actions.current.onUsed();
      timer = window.setTimeout(() => void check(), CHECK);
    };
    timer = window.setTimeout(() => void check(), CHECK);
    return () => { active = false; window.clearTimeout(timer); };
  }, [offer, expired]);
  return (
    <div className="sync-offer">
      <h3>Conectar outro aparelho</h3>
      {expired ? <p role="status">O código venceu.</p> : <>
        <p>{phone
          ? "No PC, abra Configurações, Sincronização e digite este código."
          : "No celular, abra Configurações, Sincronização e toque em Ler QR code."}</p>
        {phone ? typed : qr}
        <details>
          <summary>{phone ? "Conectar outro celular por QR code" : "A câmera não funciona? Ver o código"}</summary>
          {phone ? qr : typed}
        </details>
        <p className="muted">Vale por {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} e só pode ser usado uma vez.</p>
        {offer.newer && <p>Outro aparelho enviou uma cópia mais nova. É ela que o novo aparelho vai receber.</p>}
      </>}
      <div className="finance-actions">
        {expired && <Button onClick={onRenew}>Gerar outro código</Button>}
        <Button variant="outline" onClick={onClose}>Fechar</Button>
      </div>
    </div>
  );
}
