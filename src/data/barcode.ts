/**
 * Barcode detection. Uses the browser's BarcodeDetector where it exists (Android Chrome);
 * iOS Safari has none, so the zxing-wasm ponyfill is loaded on demand. Its .wasm file is
 * bundled with the app (and precached), never fetched from a CDN.
 */
export const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const;

export interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

let cached: Promise<Detector> | null = null;

type NativeCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

async function create(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: NativeCtor }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.length) return new Native({ formats });
    } catch {
      /* fall through to the ponyfill */
    }
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
  });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

export function getDetector(): Promise<Detector> {
  cached ??= create().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}
