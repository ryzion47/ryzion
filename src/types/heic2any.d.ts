// heic2any ships no types. Browser-only HEIC/HEIF → JPEG/PNG decoder (libheif WASM), loaded lazily
// in upload-context so iPhone photos become JPEG before upload (HEIC can't be decoded server-side).
declare module "heic2any" {
  interface Heic2AnyOptions {
    blob: Blob;
    toType?: "image/jpeg" | "image/png" | "image/gif";
    quality?: number;
  }
  function heic2any(options: Heic2AnyOptions): Promise<Blob | Blob[]>;
  export default heic2any;
}
