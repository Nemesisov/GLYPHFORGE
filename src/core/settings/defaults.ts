import { SETTINGS_VERSION, type RenderSettings } from './types';

export function defaultSettings(): RenderSettings {
  return {
    version: SETTINGS_VERSION,
    characters: {
      mode: 'ramp',
      charset: 'standard',
      customChars: '',
      invert: false,
      fontFamily: 'JetBrains Mono',
      fontWeight: 400,
      cellAspect: 0,
    },
    adjust: {
      columns: 160,
      brightness: 0,
      contrast: 1,
      gamma: 1,
      exposure: 0,
      saturation: 1,
      threshold: 0.5,
    },
    color: {
      mode: 'mono',
      foreground: '#d8ffe9',
      background: '#050807',
    },
    rain: {
      enabled: false,
      speed: 18,
      density: 0.6,
      trailLength: 18,
      mutationRate: 6,
      settle: 0.35,
      headColor: '#f2fff6',
      trailColor: '#22ff77',
      headBrightness: 1.8,
      direction: 'down',
      charset: 'katakana',
    },
    bloom: {
      enabled: true,
      strength: 0.8,
      radius: 0.5,
      threshold: 0.55,
    },
  };
}
