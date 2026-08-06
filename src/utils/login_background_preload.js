import loginBackgroundImage from "../assets/login.png";

let preloadPromise = null;
let preloadFinished = false;

export { loginBackgroundImage };

export function isLoginBackgroundImagePreloaded() {
  return preloadFinished;
}

// Warms the image into the HTTP cache from app startup, so signing out lands on
// a login page whose background is already there. Deferred until the app has
// loaded and the main thread is idle so it never competes with first paint.
export function scheduleLoginBackgroundPreload() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const start = () => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => void preloadLoginBackgroundImage(), { timeout: 3000 });
      return;
    }
    window.setTimeout(() => void preloadLoginBackgroundImage(), 1000);
  };

  if (document.readyState === "complete") {
    start();
    return;
  }

  window.addEventListener("load", start, { once: true });
}

export function preloadLoginBackgroundImage() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    preloadFinished = true;
    return Promise.resolve();
  }

  if (preloadFinished) {
    return Promise.resolve();
  }

  const existingPreload = document.querySelector('link[data-monitoring-login-bg="true"]');
  if (!existingPreload) {
    const preloadLink = document.createElement("link");
    preloadLink.rel = "preload";
    preloadLink.as = "image";
    preloadLink.href = loginBackgroundImage;
    preloadLink.fetchPriority = "high";
    preloadLink.dataset.monitoringLoginBg = "true";
    document.head.appendChild(preloadLink);
  }

  if (preloadPromise) {
    return preloadPromise;
  }

  preloadPromise = new Promise((resolve) => {
    const image = new Image();
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      preloadFinished = true;
      resolve();
    };

    const finishWithoutCacheFlag = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    image.onload = finish;
    image.onerror = finishWithoutCacheFlag;
    image.decoding = "sync";
    image.fetchPriority = "high";
    image.src = loginBackgroundImage;

    if (image.complete) {
      finish();
      return;
    }

    if (typeof image.decode === "function") {
      image.decode().then(finish).catch(finishWithoutCacheFlag);
    }
  });

  return preloadPromise;
}
