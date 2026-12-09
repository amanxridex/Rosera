import { webFrame } from 'electron';

// Injected into WebContentsView main world when Stealth Mode is active.
const STEALTH_SCRIPT = `
(() => {
  if (window.__roseraStealthApplied) return;
  Object.defineProperty(window, '__roseraStealthApplied', { value: true, enumerable: false });

  // 1. Hide automation & webdriver flags
  try {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => false,
      configurable: true,
    });
  } catch {}

  try {
    if (!navigator.plugins || navigator.plugins.length === 0) {
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
          { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
        ],
        configurable: true,
      });
    }
  } catch {}

  // 2. Neutralize DevTools size-delta detection (outerWidth - innerWidth)
  try {
    Object.defineProperty(window, 'outerWidth', {
      get: () => window.innerWidth,
      configurable: true,
    });
    Object.defineProperty(window, 'outerHeight', {
      get: () => window.innerHeight + 84,
      configurable: true,
    });
  } catch {}

  // 3. Subtle per-session canvas fingerprint noise
  try {
    const noiseSeed = (Math.random() * 4 - 2) | 0 || 1;
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function(...args) {
      try {
        const ctx = this.getContext('2d');
        if (ctx && this.width > 0 && this.height > 0) {
          const img = ctx.getImageData(0, 0, 1, 1);
          img.data[0] = (img.data[0] + noiseSeed) & 255;
          ctx.putImageData(img, 0, 0);
        }
      } catch {}
      return origToDataURL.apply(this, args);
    };
  } catch {}

  // 4. Normalize WebGL vendor/renderer strings
  try {
    const getParam = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(param) {
      if (param === 37445) return 'Google Inc. (NVIDIA)';
      if (param === 37446) return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      return getParam.apply(this, arguments);
    };
  } catch {}
})();
`;

webFrame.executeJavaScript(STEALTH_SCRIPT).catch(() => {});
