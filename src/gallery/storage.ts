const storeName = "reference-images";
let connection: Promise<IDBDatabase> | undefined;

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("finly-ui-lab-gallery", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(storeName);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function readImage(id: string): Promise<Blob | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveImage(id: string, image?: Blob) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    const store = transaction.objectStore(storeName);
    if (image) store.put(image, id);
    else store.delete(id);
  });
}

export async function optimizeImage(file: File): Promise<Blob> {
  if (
    !/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) ||
    file.size > 10 * 1024 ** 2
  ) {
    throw new Error(
      "Escolha uma imagem PNG, JPG, WebP, GIF ou AVIF de até 10 MB.",
    );
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Não foi possível abrir esta imagem.");
  });
  try {
    if (bitmap.width * bitmap.height > 40_000_000) {
      throw new Error("A imagem excede o limite de 40 megapixels.");
    }
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível preparar a imagem.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob?.type === "image/webp") resolve(blob);
          else
            reject(
              new Error("Este navegador não conseguiu gerar a imagem WebP."),
            );
        },
        "image/webp",
        0.84,
      );
    });
  } finally {
    bitmap.close();
  }
}
