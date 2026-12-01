import fs from "node:fs";

export function writeGalleryReport(catalog) {
  const images = JSON.parse(
    fs.readFileSync("src/data/gallery-images.json", "utf8"),
  );
  const libraries = {};
  for (const entry of catalog) {
    const counts = (libraries[entry.source] ??= {
      total: 0,
      withImage: 0,
      withoutImage: 0,
      interactive: 0,
      official: 0,
      demoCapture: 0,
      themeCapture: 0,
    });
    counts.total++;
    const image = images[entry.id];
    if (
      image?.originalId === entry.originalId &&
      image.source === entry.source &&
      [image.path, image.thumbnail].every((path) =>
        fs.existsSync("public" + path),
      )
    ) {
      counts.withImage++;
      if (image.status === "official") counts.official++;
      if (image.status === "demo-capture") counts.demoCapture++;
      if (image.status === "theme-capture") counts.themeCapture++;
    } else {
      counts.withoutImage++;
    }
    if (entry.component) counts.interactive++;
  }
  fs.writeFileSync(
    "docs/gallery-coverage.json",
    JSON.stringify(libraries, null, 2) + "\n",
  );
}
