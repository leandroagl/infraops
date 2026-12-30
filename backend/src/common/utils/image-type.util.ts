export interface ImageType {
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  ext: 'png' | 'jpg' | 'webp';
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

function startsWith(buf: Buffer, bytes: number[], offset = 0): boolean {
  return (
    buf.length >= offset + bytes.length &&
    bytes.every((b, i) => buf[offset + i] === b)
  );
}

/**
 * Detecta PNG/JPEG/WebP por magic bytes. Reemplaza a `file-type` (que parsea
 * decenas de formatos y tuvo un bucle infinito con ASF malformado): para el
 * avatar solo nos interesan estos tres, así que basta con mirar la cabecera.
 */
export function detectImageType(buf: Buffer): ImageType | null {
  if (startsWith(buf, PNG)) return { mime: 'image/png', ext: 'png' };
  if (startsWith(buf, JPEG)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}
