'use strict';

function createSharedFrameScheduler(host, rawTargetFps) {
  const targetFps = Math.max(2, Math.min(60, Number(rawTargetFps) || 30));
  const minimumDelay = Math.max(16, Math.round(1000 / targetFps));
  const nativeRequest = host.requestAnimationFrame.bind(host);
  const nativeCancel = host.cancelAnimationFrame.bind(host);
  const nativeSetTimeout = host.setTimeout.bind(host);
  const nativeClearTimeout = host.clearTimeout.bind(host);
  const now = () => Number(host.performance?.now?.()) || 0;

  const callbacks = new Map();
  let callbackCounter = 0;
  let nativeFrameId = 0;
  let wakeTimerId = 0;
  let lastFrameAt = Number.NEGATIVE_INFINITY;
  let released = false;

  const requestNativeFrame = () => {
    if (released || nativeFrameId || callbacks.size === 0) return;
    nativeFrameId = nativeRequest(flush);
  };

  const schedule = () => {
    if (
      released ||
      callbacks.size === 0 ||
      nativeFrameId ||
      wakeTimerId
    ) return;

    const remaining = minimumDelay - (now() - lastFrameAt);
    if (remaining > 1 && Number.isFinite(remaining)) {
      wakeTimerId = nativeSetTimeout(() => {
        wakeTimerId = 0;
        requestNativeFrame();
      }, remaining);
      return;
    }

    requestNativeFrame();
  };

  function flush(timestamp) {
    nativeFrameId = 0;
    if (released || callbacks.size === 0) return;

    const remaining = minimumDelay - (timestamp - lastFrameAt);
    if (remaining > 1 && Number.isFinite(remaining)) {
      wakeTimerId = nativeSetTimeout(() => {
        wakeTimerId = 0;
        requestNativeFrame();
      }, remaining);
      return;
    }

    lastFrameAt = timestamp;
    const batch = Array.from(callbacks.values());
    callbacks.clear();

    for (const callback of batch) {
      try {
        callback(timestamp);
      } catch (error) {
        nativeSetTimeout(() => {
          throw error;
        }, 0);
      }
    }

    schedule();
  }

  const request = (callback) => {
    if (typeof callback !== 'function') {
      throw new TypeError('requestAnimationFrame exige uma função.');
    }

    const id = ++callbackCounter;
    callbacks.set(id, callback);
    schedule();
    return id;
  };

  const cancel = (id) => {
    callbacks.delete(id);
    if (callbacks.size > 0) return;

    if (nativeFrameId) {
      nativeCancel(nativeFrameId);
      nativeFrameId = 0;
    }

    if (wakeTimerId) {
      nativeClearTimeout(wakeTimerId);
      wakeTimerId = 0;
    }
  };

  const release = () => {
    if (released) return;
    released = true;

    if (nativeFrameId) nativeCancel(nativeFrameId);
    if (wakeTimerId) nativeClearTimeout(wakeTimerId);
    nativeFrameId = 0;
    wakeTimerId = 0;

    const pending = Array.from(callbacks.values());
    callbacks.clear();
    for (const callback of pending) nativeRequest(callback);
  };

  return {
    request,
    cancel,
    release,
    minimumDelay
  };
}

function installVisualPerformanceRuntime(config, schedulerFactory) {
  const previous = window.__FZN_PERFORMANCE__;
  try { previous?.restore?.(); } catch {}

  const state = {
    version: 3,
    restoreRequestAnimationFrame: window.requestAnimationFrame.bind(window),
    restoreCancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scheduler: null,
    paintSuppressionStyle: null,
    pausedMedia: new Set(),
    mediaPlayHandler: null,
    restored: false
  };

  window.__FZN_PERFORMANCE__ = state;

  if (config.suppressPaint) {
    const paintStyle = document.createElement('style');
    paintStyle.setAttribute('data-fzn-paint-suppression', '1');
    paintStyle.textContent = 'html { visibility: hidden !important; }';
    document.documentElement.appendChild(paintStyle);
    state.paintSuppressionStyle = paintStyle;
  }

  for (const selector of config.selectors || []) {
    let elements = [];
    try {
      elements = document.querySelectorAll(selector);
    } catch {}

    for (const element of elements) {
      let containsChat = false;
      try {
        containsChat =
          element.matches('[class*="chat" i], [id*="chat" i]') ||
          Boolean(element.querySelector(
            '[class*="chat" i], [id*="chat" i]'
          ));
      } catch {}

      if (
        containsChat ||
        element.tagName === 'CANVAS' ||
        element.closest('main, #game, .game, .game-container')
      ) {
        continue;
      }

      element.style.setProperty('display', 'none', 'important');
      element.setAttribute('data-fzn-hidden', '1');
    }
  }

  if (config.pauseDecorativeMedia) {
    const pauseIfDecorativeVideo = (media) => {
      if (!media || media.tagName !== 'VIDEO' || media.paused) return;

      const decorative = Boolean(
        media.muted ||
        media.autoplay ||
        media.loop ||
        media.hasAttribute('playsinline')
      );
      if (!decorative) return;

      state.pausedMedia.add(media);
      try { media.pause(); } catch {}
    };

    for (const media of document.querySelectorAll('video')) {
      pauseIfDecorativeVideo(media);
    }

    state.mediaPlayHandler = (event) => {
      pauseIfDecorativeVideo(event.target);
    };
    document.addEventListener('play', state.mediaPlayHandler, true);
  }

  if (config.experimental) {
    state.scheduler = schedulerFactory(window, config.targetFps);
    window.requestAnimationFrame = state.scheduler.request;
    window.cancelAnimationFrame = state.scheduler.cancel;
  }

  state.restore = () => {
    if (state.restored) return;
    state.restored = true;

    window.requestAnimationFrame = state.restoreRequestAnimationFrame;
    window.cancelAnimationFrame = state.restoreCancelAnimationFrame;
    state.scheduler?.release?.();
    state.paintSuppressionStyle?.remove?.();

    if (state.mediaPlayHandler) {
      document.removeEventListener('play', state.mediaPlayHandler, true);
    }

    for (const media of state.pausedMedia) {
      if (!media?.isConnected || !media.paused) continue;
      try {
        Promise.resolve(media.play()).catch(() => {});
      } catch {}
    }
    state.pausedMedia.clear();

    for (const element of document.querySelectorAll('[data-fzn-hidden="1"]')) {
      element.style.removeProperty('display');
      element.removeAttribute('data-fzn-hidden');
    }
  };

  return {
    ok: true,
    mode: config.experimental ? 'experimental' : 'safe',
    targetFps: config.targetFps,
    schedulerVersion: state.version
  };
}

function buildVisualPerformanceScript(options = {}) {
  const config = {
    experimental: Boolean(options.experimental),
    suppressPaint: Boolean(options.suppressPaint),
    pauseDecorativeMedia: Boolean(options.pauseDecorativeMedia),
    targetFps: Math.max(2, Math.min(60, Number(options.targetFps) || 30)),
    selectors: Array.isArray(options.selectors)
      ? options.selectors.filter((value) => typeof value === 'string')
      : []
  };

  return `(${installVisualPerformanceRuntime.toString()})(` +
    `${JSON.stringify(config)}, ${createSharedFrameScheduler.toString()})`;
}

module.exports = {
  buildVisualPerformanceScript,
  createSharedFrameScheduler
};
