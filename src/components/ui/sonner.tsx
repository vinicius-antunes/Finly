// Avisos com o Sonner (padrão do shadcn/ui), desenhados com o visual do aviso que o Finly já tinha.
import { CheckCircle2, X } from "lucide-react";
import { Toaster as Sonner, toast } from "sonner";
import { Button } from "./button";

export type Notice = string | { text: string; actionLabel: string; action: () => void };

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      offset={24}
      // Celular: acima da barra de abas (F6).
      mobileOffset={{ bottom: "calc(var(--tabbar-space, 0px) + 16px)", left: 16, right: 16 }}
      gap={10}
      visibleToasts={3}
      containerAriaLabel="Avisos"
      toastOptions={{ unstyled: true }}
    />
  );
}

function FinlyToast({ id, notice }: { id: string | number; notice: Notice }) {
  const text = typeof notice === "string" ? notice : notice.text;
  const backup = text.startsWith("Backup importado");
  return (
    <div className="success-toast" role="status">
      <CheckCircle2 aria-hidden="true" />
      <div>
        {backup ? (
          <>
            <strong>Backup importado!</strong>
            <p>{text.match(/\d+ lançamentos restaurados/)?.[0]}</p>
          </>
        ) : (
          <p>{text}</p>
        )}
        {typeof notice !== "string" && (
          <Button variant="link" size="sm" className="success-toast-action"
            onClick={() => { notice.action(); toast.dismiss(id); }}>
            {notice.actionLabel}
          </Button>
        )}
      </div>
      <Button variant="ghost" aria-label="Fechar aviso" onClick={() => toast.dismiss(id)}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Mostra um aviso de sucesso. Avisos com ação ficam mais tempo na tela. */
export function notify(notice: Notice) {
  if (!notice) return;
  const text = typeof notice === "string" ? notice : notice.text;
  toast.custom((id) => <FinlyToast id={id} notice={notice} />, {
    id: text,
    duration: typeof notice === "string" ? 5000 : 8000,
  });
}
