import images from "../data/gallery-images.json";

export type GalleryImage = {
  status: "demo-capture" | "theme-capture" | "official";
  originalId: string;
  source: string;
  origin: string;
  attribution: string;
  license: string;
  thumbnail: string;
  path: string;
  width: number;
  height: number;
};

export type GalleryEntry = {
  id: string;
  originalId: string;
  name: string;
  description: string;
  source: string;
  code: string;
  demo: string;
  license: string;
  component: string | null;
};

const manifest: Partial<Record<string, GalleryImage>> = images as Record<
  string,
  GalleryImage
>;

export function galleryImage(entry: GalleryEntry) {
  const image = manifest[entry.id];
  return image?.originalId === entry.originalId && image.source === entry.source
    ? image
    : undefined;
}

export const caption: Record<GalleryImage["status"], string> = {
  "demo-capture": "Captura da demonstração local",
  "theme-capture": "Amostra com os tokens oficiais do tema",
  official: "Imagem oficial",
};
