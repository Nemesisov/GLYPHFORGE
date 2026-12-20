import type { Platform } from './index';

/** Browser: files are offered as a normal download (the browser decides where they go). */
export const webPlatform: Platform = {
  kind: 'web',
  saveFile(data, opts) {
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = opts.name;
    a.click();
    // The download has started by then; keep the URL alive generously for slow disks.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return Promise.resolve({ saved: true });
  },
};
