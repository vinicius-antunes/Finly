import { NotificationList, NotificationWelcome } from "../notifications/Controls";
import type { Source } from "../notifications/rules";
import type { NotificationCenter } from "../notifications/useNotifications";
import { Modal } from "./ui";

/** Boas-vindas das notificações (primeiro uso) e painel de notificações do sino. */
export function NotificationDialogs({
  center,
  open,
  onClose,
  onSource,
  sourceExists,
  onSettings,
}: {
  center: NotificationCenter;
  open: boolean;
  onClose: () => void;
  onSource: (source: Source) => void;
  sourceExists: (source: Source) => boolean;
  onSettings: () => void;
}) {
  return (
    <>
      {!center.local.onboarded && (
        <Modal title="Bem-vindo ao Finly" className="notification-welcome" hideCancel
          onClose={() => center.configure(center.local.preferences)}>
          <NotificationWelcome preferences={center.local.preferences} onContinue={center.configure} />
        </Modal>
      )}
      {open && (
        <Modal title="Notificações" compact onClose={onClose}>
          <NotificationList center={center} onSource={onSource}
            sourceExists={sourceExists}
            onSettings={onSettings} />
        </Modal>
      )}
    </>
  );
}
