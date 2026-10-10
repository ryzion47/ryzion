// libheif-js ships types for its own entrypoints but not the "/wasm-bundle" subpath (no exports
// map). Minimal declaration for the self-contained WASM build used by the uploader's HEIC→JPEG
// converter. Pure WebAssembly (no eval) — needs only CSP 'wasm-unsafe-eval'.
declare module "libheif-js/wasm-bundle" {
  interface HeifDisplayData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  }
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(target: HeifDisplayData, cb: (result: HeifDisplayData | null) => void): void;
    free?(): void;
  }
  interface HeifDecoderInstance {
    decode(buffer: Uint8Array | ArrayBuffer): HeifImage[];
  }
  interface LibHeif {
    ready?: Promise<void>;
    HeifDecoder: new () => HeifDecoderInstance;
  }
  const libheif: LibHeif;
  export default libheif;
}
