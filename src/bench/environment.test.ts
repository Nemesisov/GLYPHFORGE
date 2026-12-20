import { describe, expect, it } from 'vitest';
import { browserLabel, osLabel, runtimeLabel, webviewLabel } from './environment';

const UA = {
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.4402.72',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0',
  webkitGtk: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)',
};

describe('environment labels', () => {
  it('names browsers and operating systems', () => {
    expect(browserLabel(UA.chrome)).toBe('Chrome 159');
    expect(browserLabel(UA.edge)).toBe('Edge 159');
    expect(browserLabel(UA.firefox)).toBe('Firefox 162');
    expect(osLabel(UA.edge)).toBe('Windows');
    expect(osLabel(UA.firefox)).toBe('Linux');
  });

  it('names the desktop webview engine', () => {
    // The Windows desktop app runs in WebView2, whose user agent looks like Edge.
    expect(webviewLabel(UA.edge)).toBe('WebView2 159');
    expect(webviewLabel(UA.webkitGtk)).toBe('WebKitGTK');
  });

  it('labels the runtime for benchmark reports', () => {
    expect(runtimeLabel(UA.edge, false)).toBe('Edge 159');
    expect(runtimeLabel(UA.edge, true)).toBe('Desktop app · WebView2 159');
    expect(runtimeLabel(UA.webkitGtk, true)).toBe('Desktop app · WebKitGTK');
  });
});
