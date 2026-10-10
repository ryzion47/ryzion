// heic-convert ships no types. It decodes HEIC/HEIF (which Sharp's prebuilt libheif can't, for
// lack of an HEVC decoder plugin) to a JPEG/PNG ArrayBuffer using WASM libheif — so it runs on
// Vercel's serverless runtime without any native dependency.
declare module "heic-convert" {
  interface HeicConvertOptions {
    buffer: Buffer | Uint8Array;
    format: "JPEG" | "PNG";
    /** 0..1, JPEG only. */
    quality?: number;
  }
  function convert(options: HeicConvertOptions): Promise<ArrayBuffer>;
  export default convert;
}
