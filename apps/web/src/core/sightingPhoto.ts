// Re-encode pixels, never copy source bytes or EXIF blocks into storage.
export async function cleanPhoto(file: Blob) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1440 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('Photo unavailable'))),
        'image/jpeg',
        0.84,
      ),
    );
  } finally {
    image.close();
  }
}
export function photo(id: string, blob?: Blob) {
  return new Promise<Blob | undefined>((resolve, reject) => {
    const open = indexedDB.open('fstg-observation-photos', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('photos', blob ? 'readwrite' : 'readonly');
      const store = tx.objectStore('photos');
      const request = blob ? store.put(blob, id) : store.get(id);
      tx.oncomplete = () => resolve(blob ?? request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
