import { describe, expect, it } from 'vitest';
import { imageFormat } from './decoders';
import { classifyFile } from './sources';

const file = (name: string, type = '') => ({ name, type }) as File;

describe('image format detection', () => {
  it('routes formats the browser cannot decode to our decoders', () => {
    expect(imageFormat(file('a.svg', 'image/svg+xml'))).toBe('svg');
    expect(imageFormat(file('scan.TIF'))).toBe('tiff');
    expect(imageFormat(file('scan.tiff', 'image/tiff'))).toBe('tiff');
    expect(imageFormat(file('art.psd'))).toBe('psd');
    expect(imageFormat(file('art.bin', 'image/vnd.adobe.photoshop'))).toBe('psd');
    expect(imageFormat(file('photo.jpg', 'image/jpeg'))).toBe('native');
    expect(imageFormat(file('anim.gif', 'image/gif'))).toBe('native');
  });
  it('classifies files without a MIME type by extension', () => {
    for (const n of ['a.tif', 'a.tiff', 'a.psd', 'a.svg', 'a.apng', 'a.ico', 'a.avif'])
      expect(classifyFile(file(n))).toBe('image');
    for (const n of ['a.mkv', 'a.mov', 'a.m4v']) expect(classifyFile(file(n))).toBe('video');
    expect(classifyFile(file('notes.txt'))).toBeNull();
  });
});
