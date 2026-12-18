/** Client-side barcode helpers aligned with backend `productBarcode.ts`. */

export type BarcodeSymbology = 'EAN13' | 'CODE128';

export function ean13CheckDigit(digits12: string): string {
  if (!/^\d{12}$/.test(digits12)) {
    throw new Error('EAN-13 body must be exactly 12 digits');
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const n = Number(digits12[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return ean13CheckDigit(code.slice(0, 12)) === code[12];
}

/** Map organization settings format to JsBarcode format. */
export function toJsBarcodeFormat(format: 'EAN-13' | 'CODE-128' | string | null | undefined): BarcodeSymbology {
  return format === 'CODE-128' ? 'CODE128' : 'EAN13';
}

/**
 * USB HID scanners typically emit characters in <30ms bursts and end with Enter.
 * Track inter-key timing so we can treat a burst as a scan (vs slow typing).
 */
export function createScanBurstDetector(maxGapMs = 45) {
  let lastAt = 0;
  let burstLen = 0;

  return {
    noteKey(): number {
      const now = Date.now();
      if (lastAt === 0 || now - lastAt > maxGapMs) {
        burstLen = 1;
      } else {
        burstLen += 1;
      }
      lastAt = now;
      return burstLen;
    },
    reset() {
      lastAt = 0;
      burstLen = 0;
    },
    get length() {
      return burstLen;
    },
  };
}
