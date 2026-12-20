/** Short OS / browser labels for benchmark reports (from the user agent; nothing leaves the machine). */
import { isDesktop } from '../platform';

export function browserLabel(ua: string = navigator.userAgent): string {
  const edge = /Edg\/(\d+)/.exec(ua);
  if (edge) return `Edge ${edge[1]}`;
  const firefox = /Firefox\/(\d+)/.exec(ua);
  if (firefox) return `Firefox ${firefox[1]}`;
  const opera = /OPR\/(\d+)/.exec(ua);
  if (opera) return `Opera ${opera[1]}`;
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome) return `Chrome ${chrome[1]}`;
  const safari = /Version\/(\d+).*Safari/.exec(ua);
  if (safari) return `Safari ${safari[1]}`;
  if (/Tauri/i.test(ua)) return 'Tauri webview';
  return 'Unknown browser';
}

export function osLabel(ua: string = navigator.userAgent): string {
  if (/Windows NT/.test(ua)) return 'Windows';
  if (/Android/.test(ua)) return 'Android';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  if (/Mac OS X/.test(ua)) return 'macOS';
  return 'Unknown OS';
}

/** Engine behind the desktop app's window: WebView2 (Chromium) on Windows, WebKitGTK on Linux. */
export function webviewLabel(ua: string = navigator.userAgent): string {
  const edge = /Edg\/(\d+)/.exec(ua);
  if (edge) return `WebView2 ${edge[1]}`;
  if (/AppleWebKit/.test(ua) && /Linux/.test(ua) && !/Chrome\//.test(ua)) return 'WebKitGTK';
  if (/AppleWebKit/.test(ua) && /Mac OS X/.test(ua)) return 'WKWebView';
  return browserLabel(ua);
}

/** "Chrome 159" in the browser, "Desktop app · WebView2 159" inside the Tauri app. */
export function runtimeLabel(ua: string = navigator.userAgent, desktop: boolean = isDesktop()): string {
  return desktop ? `Desktop app · ${webviewLabel(ua)}` : browserLabel(ua);
}
