import { NotificationList } from "../notifications/Controls";
import type { Source } from "../notifications/rules";
import type { NotificationCenter } from "../notifications/useNotifications";
import { Modal } from "./ui";

/** Painel de notificações do sino. */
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
