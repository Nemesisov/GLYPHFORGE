import { describe, expect, it } from 'vitest';
import { cleanRendererString, parseRendererString } from './gpu-name';

describe('GPU renderer strings', () => {
  it('extracts the marketing name from ANGLE strings', () => {
    expect(
      cleanRendererString(
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti (0x00002C05) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      ),
    ).toBe('NVIDIA GeForce RTX 5070 Ti');
    expect(
      cleanRendererString(
        'ANGLE (AMD, AMD Radeon(TM) Graphics (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      ),
    ).toBe('AMD Radeon(TM) Graphics');
  });

  it('keeps plain Mesa / driver strings', () => {
    expect(
      cleanRendererString('AMD Radeon Graphics (radeonsi, raphael_mendocino, LLVM 19.1.7, DRM 3.61)'),
    ).toBe('AMD Radeon Graphics (radeonsi, raphael_mendocino, LLVM 19.1.7, DRM 3.61)');
  });

  it("does not show Firefox's generalized model name, only the vendor", () => {
    expect(
      parseRendererString('ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar'),
    ).toEqual({
      name: 'NVIDIA',
      hidden: true,
    });
    expect(
      parseRendererString(
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti (0x00002C05) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      ),
    ).toEqual({
      name: 'NVIDIA GeForce RTX 5070 Ti',
      hidden: false,
    });
  });
});
