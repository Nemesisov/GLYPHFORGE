/** Short OS / browser labels for benchmark reports (from the user agent; nothing leaves the machine). */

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
