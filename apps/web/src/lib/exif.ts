import type { GeoCoordinate } from '@instacurate/shared-schemas';

export interface ParsedExifMetadata {
  createdAt?: number;
  orientation: number;
  location?: GeoCoordinate;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset + 8 > view.byteLength) return 0;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  return den === 0 ? 0 : num / den;
}

function dmsToDecimal(d: number, m: number, s: number, ref: string): number {
  const dec = d + m / 60 + s / 3600;
  return ref === 'S' || ref === 'W' ? -dec : dec;
}

function parseExifDate(raw: string): number | undefined {
  // Format: "YYYY:MM:DD HH:MM:SS"
  const m = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  const ts = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6])
  );
  return Number.isNaN(ts) ? undefined : ts;
}

export async function parseJpegExif(file: Blob): Promise<ParsedExifMetadata> {
  const result: ParsedExifMetadata = { orientation: 1 };
  try {
    const slice = await file.slice(0, 131072).arrayBuffer();
    const view = new DataView(slice);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return result;
    }

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        const header = readAscii(view, offset + 2, 6);
        if (header !== 'Exif') return result;
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return result;

        const le = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, le);
        let exifIfdOffset = 0;
        let gpsIfdOffset = 0;

        const readIfd = (ifdStart: number, onEntry: (tag: number, count: number, valOffset: number, inlineVal: number) => void) => {
          if (ifdStart + 2 > view.byteLength) return;
          const count = view.getUint16(ifdStart, le);
          for (let i = 0; i < count; i++) {
            const entry = ifdStart + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = view.getUint16(entry, le);
            const cnt = view.getUint32(entry + 4, le);
            const valOffset = tiffStart + view.getUint32(entry + 8, le);
            const inlineVal = view.getUint16(entry + 8, le);
            onEntry(tag, cnt, valOffset, inlineVal);
          }
        };

        readIfd(tiffStart + firstIfdOffset, (tag, cnt, valOffset, inlineVal) => {
          if (tag === 0x0112) result.orientation = inlineVal || 1;
          if (tag === 0x0132 && cnt >= 19 && !result.createdAt) {
            result.createdAt = parseExifDate(readAscii(view, valOffset, cnt));
          }
          if (tag === 0x8769) exifIfdOffset = valOffset;
          if (tag === 0x8825) gpsIfdOffset = valOffset;
        });

        if (exifIfdOffset > 0) {
          readIfd(exifIfdOffset, (tag, cnt, valOffset) => {
            if (tag === 0x9003 && cnt >= 19) {
              const dt = parseExifDate(readAscii(view, valOffset, cnt));
              if (dt) result.createdAt = dt;
            }
          });
        }

        if (gpsIfdOffset > 0) {
          let latRef = 'N';
          let lonRef = 'E';
          let latVal: number | undefined;
          let lonVal: number | undefined;
          readIfd(gpsIfdOffset, (tag, cnt, valOffset, inlineVal) => {
            if (tag === 0x0001) latRef = String.fromCharCode(inlineVal & 0xff);
            if (tag === 0x0003) lonRef = String.fromCharCode(inlineVal & 0xff);
            if (tag === 0x0002 && cnt === 3) {
              latVal = dmsToDecimal(
                readRational(view, valOffset, le),
                readRational(view, valOffset + 8, le),
                readRational(view, valOffset + 16, le),
                latRef
              );
            }
            if (tag === 0x0004 && cnt === 3) {
              lonVal = dmsToDecimal(
                readRational(view, valOffset, le),
                readRational(view, valOffset + 8, le),
                readRational(view, valOffset + 16, le),
                lonRef
              );
            }
          });
          if (
            typeof latVal === 'number' &&
            typeof lonVal === 'number' &&
            Number.isFinite(latVal) &&
            Number.isFinite(lonVal) &&
            (Math.abs(latVal) > 0.0001 || Math.abs(lonVal) > 0.0001)
          ) {
            result.location = { latitude: latVal, longitude: lonVal };
          }
        }
        return result;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        if (offset + 2 > view.byteLength) break;
        const size = view.getUint16(offset, false);
        offset += size;
      }
    }
  } catch {
    return result;
  }
  return result;
}
