import { detectImageType } from './image-type.util';

describe('detectImageType', () => {
  it('detecta PNG', () => {
    const buf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
    ]);
    expect(detectImageType(buf)).toEqual({ mime: 'image/png', ext: 'png' });
  });

  it('detecta JPEG', () => {
    const buf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectImageType(buf)).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
  });

  it('detecta WebP', () => {
    const buf = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from('WEBPVP8 '),
    ]);
    expect(detectImageType(buf)).toEqual({ mime: 'image/webp', ext: 'webp' });
  });

  it('rechaza un RIFF que no es WebP (ej. WAV/AVI)', () => {
    const buf = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from('WAVEfmt '),
    ]);
    expect(detectImageType(buf)).toBeNull();
  });

  it('rechaza PDF, texto y buffers cortos o vacíos', () => {
    expect(detectImageType(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(detectImageType(Buffer.from('not-an-image'))).toBeNull();
    expect(detectImageType(Buffer.from([0x89, 0x50]))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});
