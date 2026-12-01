import fs from "node:fs";
import { describe, expect, it } from "vitest";
import catalog from "../src/data/catalog.json";
import images from "../src/data/gallery-images.json";
import { galleryImage } from "../src/gallery/metadata";

describe("gallery metadata and assets", () => {
  it("assigns each WebP pair to exactly one original reference", () => {
    const used = new Set<string>();
    for (const [id, image] of Object.entries(images)) {
      const entry = catalog.find((item) => item.id === id);
      // A removed registry item may return later. The association is retained.
      if (entry) {
        expect(galleryImage(entry)).toEqual(image);
        expect(
          galleryImage({ ...entry, originalId: "different" }),
        ).toBeUndefined();
      }
      expect(image.origin.startsWith("https://")).toBe(true);
      expect(image.attribution).toBeTruthy();
      for (const path of [image.thumbnail, image.path]) {
        expect(used.has(path)).toBe(false);
        used.add(path);
        const data = fs.readFileSync("public" + path);
        expect(data.toString("ascii", 8, 12)).toBe("WEBP");
        expect(data.byteLength).toBeLessThan(250_000);
      }
    }
  });

  it("covers the integrated demos and the registry-backed themes", () => {
    for (const entry of catalog.filter(
      (item) => item.component || item.source === "tweakcn",
    )) {
      expect(galleryImage(entry)?.status).toBe(
        entry.component ? "demo-capture" : "theme-capture",
      );
    }
  });

  it("leaves a restricted component without a placeholder asset", () => {
    const entry = catalog.find((item) => item.source === "reactbits")!;
    expect(galleryImage(entry)).toBeUndefined();
  });
});
