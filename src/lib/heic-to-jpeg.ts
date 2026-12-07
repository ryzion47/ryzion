/**
 * Convert an iPhone HEIC/HEIF to JPEG in the browser before upload. HEIC can't be decoded in the
 * server (Vercel) derivative pipeline — libheif WASM won't bundle there — and most browsers can't
 * display it, so we decode it at the source. We use libheif-js (pure WebAssembly, no eval) so the
 * CSP needs only 'wasm-unsafe-eval', not 'unsafe-eval'. It's imported lazily so its WASM never
 * weighs down the main bundle. If anything fails we fall back to the original file rather than
 * block the upload.
 *
 * Browser-only. Shared by the gallery uploader and the invitation builder.
 */
export async function maybeConvertHeicToJpeg(file: File): Promise<File> {
  const looksHeic = /\.(heic|heif)$/i.test(file.name) || /^image\/(heic|heif)/i.test(file.type);
  if (!looksHeic) return file;
  try {
    const mod = await import("libheif-js/wasm-bundle");
    const libheif = mod.default ?? (mod as unknown as typeof mod.default);
    if (libheif.ready) await libheif.ready;

    const decoder = new libheif.HeifDecoder();
    const images = decoder.decode(new Uint8Array(await file.arrayBuffer()));
    if (!images.length) throw new Error("no image in HEIC");
    const img = images[0];
    const width = img.get_width();
    const height = img.get_height();
    const rgba = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      img.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (d) =>
        d ? resolve(d.data) : reject(new Error("HEIF decode failed")),
      );
    });
    for (const i of images) i.free?.();

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d canvas context");
    const imageData = ctx.createImageData(width, height);
    imageData.data.set(rgba);
    ctx.putImageData(imageData, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("canvas.toBlob returned null");

    const name = file.name.replace(/\.(heic|heif)$/i, ".jpg");
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch (err) {
    console.warn("[upload] HEIC→JPEG conversion failed; uploading original", err);
    return file;
  }
}
