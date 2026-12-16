// Shrinks a phone photo before upload. A 1–5 MB camera photo often fails to
// upload on a weak mobile connection; a resized JPEG of a few hundred KB is
// still clear enough to read the scratch card.
//
// Never throws: if the browser cannot decode or re-encode the image, or the
// result is not smaller, the original file is returned unchanged.

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;
// Files already this small are sent as they are.
const SKIP_BELOW_BYTES = 400 * 1024;

export async function compressImage(file: File): Promise<File> {
  if (file.size <= SKIP_BELOW_BYTES || typeof createImageBitmap !== "function") {
    return file;
  }
  try {
    // "from-image" applies the EXIF rotation, so portrait photos stay upright.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    // JPEG has no transparency; paint white so transparent PNGs don't turn black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;

    // The backend checks both the MIME type and the extension.
    const name = `${file.name.replace(/\.[^.]+$/, "") || "scratch-card"}.jpg`;
    return new File([blob], name, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}
