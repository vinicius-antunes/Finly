import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import { ArrowUpRight, Expand, Plus, X } from "lucide-react";
import { Button } from "../components/ui/button";
import { caption, galleryImage, type GalleryEntry } from "./metadata";
import { optimizeImage, readImage, saveImage } from "./storage";
import "./gallery.css";

const changed = "finly-gallery-image-changed";

function usePersonalImage(id: string) {
  const [image, setImage] = useState<{ id: string; url: string }>();
  useEffect(() => {
    let active = true;
    let version = 0;
    let url: string | undefined;
    function refresh() {
      const request = ++version;
      void readImage(id)
        .then((blob) => {
          if (!active || version !== request) return;
          if (url) URL.revokeObjectURL(url);
          url = blob ? URL.createObjectURL(blob) : undefined;
          setImage(url ? { id, url } : undefined);
        })
        .catch(() => {
          // The gallery can still show the bundled preview with local storage disabled.
        });
    }
    const listener = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) refresh();
    };
    refresh();
    window.addEventListener(changed, listener);
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
      window.removeEventListener(changed, listener);
    };
  }, [id]);
  return image?.id === id ? image.url : undefined;
}

function Picture({
  entry,
  custom,
  enlarged = false,
}: {
  entry: GalleryEntry;
  custom?: string;
  enlarged?: boolean;
}) {
  const image = galleryImage(entry);
  const [failed, setFailed] = useState<string[]>([]);
  const bundled = image && (enlarged ? image.path : image.thumbnail);
  const src = [custom, bundled].find((url) => url && !failed.includes(url));
  if (!src)
    return <span className="gallery-unavailable">Prévia indisponível</span>;
  return (
    <img
      key={src}
      className="gallery-image"
      src={src}
      alt={`Prévia de ${entry.name}`}
      data-origin={src === custom ? "personal" : image?.status}
      loading={enlarged ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed((urls) => [...urls, src])}
    />
  );
}

export function GalleryThumbnail({
  entry,
  onOpen,
}: {
  entry: GalleryEntry;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const custom = usePersonalImage(entry.id);
  return (
    <button
      type="button"
      className="gallery-open"
      aria-label={`Ampliar ${entry.name}`}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Picture entry={entry} custom={custom} />
      <span className="gallery-expand" aria-hidden="true">
        <Expand size={15} />
      </span>
    </button>
  );
}

export function GalleryDetail({
  entry,
  onClose,
  trigger,
  onAdd,
}: {
  entry: GalleryEntry;
  onClose: () => void;
  trigger: HTMLButtonElement;
  onAdd?: () => boolean;
}) {
  const custom = usePersonalImage(entry.id);
  const image = galleryImage(entry);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function update(file?: File) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await saveImage(entry.id, file ? await optimizeImage(file) : undefined);
      window.dispatchEvent(new CustomEvent(changed, { detail: entry.id }));
      setMessage(
        file
          ? "Imagem salva neste navegador."
          : "Imagem personalizada removida.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Não foi possível salvar a imagem neste navegador.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="gallery-overlay" />
        <Dialog.Content
          className="gallery-detail"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.focus();
          }}
        >
          <header>
            <div>
              <span>
                {entry.source} · {entry.originalId}
              </span>
              <Dialog.Title>{entry.name}</Dialog.Title>
            </div>
            <Dialog.Close aria-label="Fechar prévia">
              <X size={20} />
            </Dialog.Close>
          </header>
          <div className="gallery-large">
            <Picture entry={entry} custom={custom} enlarged />
          </div>
          <div className="gallery-credit">
            {custom
              ? "Imagem personalizada · neste navegador"
              : image && (
                  <>
                    {caption[image.status]} · {image.attribution} ·{" "}
                    {image.license}{" "}
                    <a href={image.origin} target="_blank" rel="noreferrer">
                      Fonte da imagem <ArrowUpRight size={12} />
                    </a>
                  </>
                )}
          </div>
          <Dialog.Description>{entry.description}</Dialog.Description>
          <p>Licença do componente · {entry.license}</p>
          <div className="gallery-detail-actions">
            <a href={entry.demo} target="_blank" rel="noreferrer">
              Demo oficial <ArrowUpRight size={14} />
            </a>
            <a href={entry.code} target="_blank" rel="noreferrer">
              Ver origem <ArrowUpRight size={14} />
            </a>
            {onAdd && (
              <Button
                type="button"
                onClick={() =>
                  setMessage(
                    onAdd()
                      ? "Componente adicionado ao playground."
                      : "A composição atingiu o limite de 24 instâncias.",
                  )
                }
              >
                Adicionar ao playground <Plus size={14} />
              </Button>
            )}
          </div>
          <div className="gallery-upload">
            <label>
              {custom
                ? "Substituir imagem personalizada"
                : "Anexar imagem personalizada"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                disabled={busy}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void update(file);
                }}
              />
            </label>
            {custom && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void update()}
              >
                Remover imagem personalizada
              </Button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <p role="status">{busy ? "Salvando imagem…" : message}</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
