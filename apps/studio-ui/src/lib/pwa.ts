import { useEffect, useSyncExternalStore } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: readonly string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type ShareFilesOutcome = "shared" | "cancelled" | "unsupported" | "error";

export interface ShareFilesPayload {
  files: readonly File[];
  title?: string;
  text?: string;
}

export interface ShareNavigatorLike {
  canShare?: (data?: ShareData) => boolean;
  share?: (data?: ShareData) => Promise<void>;
}

export interface ScreenWakeLockHandle {
  readonly active: boolean;
  release(): Promise<void>;
}

export type PwaInstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface PwaStateSnapshot {
  canInstall: boolean;
  isInstalled: boolean;
  isIosSafari: boolean;
  isOnline: boolean;
  updateAvailable: boolean;
}

export interface PwaStatus extends PwaStateSnapshot {
  promptInstall: () => Promise<PwaInstallOutcome>;
  applyUpdate: () => Promise<boolean>;
}

interface StandaloneNavigatorLike {
  standalone?: boolean;
}

interface WakeLockSentinelLike {
  readonly released?: boolean;
  release(): Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
  removeEventListener?: (type: "release", listener: () => void) => void;
}

interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

interface MediaQueryListLike {
  readonly matches: boolean;
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
  addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
}

const IOS_NON_SAFARI_PATTERN =
  /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|YaBrowser|GSA|FBAN|FBAV|Instagram|Line\/|MicroMessenger/i;

function isAbortError(error: unknown): boolean {
  if (error instanceof Error && error.name === "AbortError") {
    return true;
  }
  if (typeof error === "object" && error !== null && "name" in error) {
    return (error as { name?: unknown }).name === "AbortError";
  }
  return false;
}

function isBeforeInstallPromptEvent(event: Event): event is BeforeInstallPromptEvent {
  return (
    "prompt" in event &&
    typeof (event as Partial<BeforeInstallPromptEvent>).prompt === "function" &&
    "userChoice" in event
  );
}

/**
 * Returns true when running inside an installed standalone PWA window
 * (CSS display-mode: standalone or iOS Safari home-screen navigator.standalone).
 */
export function isStandaloneDisplayMode(
  win?: Pick<Window, "matchMedia"> | null,
  nav?: StandaloneNavigatorLike | null,
): boolean {
  const targetNav =
    nav === undefined
      ? typeof navigator !== "undefined"
        ? (navigator as Navigator & StandaloneNavigatorLike)
        : null
      : nav;

  if (targetNav?.standalone === true) {
    return true;
  }

  const targetWin =
    win === undefined ? (typeof window !== "undefined" ? window : null) : win;

  if (targetWin && typeof targetWin.matchMedia === "function") {
    try {
      return targetWin.matchMedia("(display-mode: standalone)").matches === true;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Detects Safari running on iPhone, iPad, iPod, or iPadOS desktop-class Safari
 * while excluding third-party iOS browsers (Chrome, Firefox, Edge, in-app webviews),
 * Android browsers, and macOS/Windows desktop browsers.
 */
export function detectIosSafari(userAgent?: string, maxTouchPoints?: number): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
        ? navigator.userAgent
        : "";

  if (!ua || /Android/i.test(ua)) {
    return false;
  }

  const touchPoints =
    maxTouchPoints !== undefined
      ? maxTouchPoints
      : typeof navigator !== "undefined" && typeof navigator.maxTouchPoints === "number"
        ? navigator.maxTouchPoints
        : 0;

  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);

  if (!isIosDevice) {
    return false;
  }

  return (
    /AppleWebKit/i.test(ua) &&
    /Safari/i.test(ua) &&
    !IOS_NON_SAFARI_PATTERN.test(ua)
  );
}

/**
 * Checks whether the Web Share API Level 2 supports sharing the provided files.
 */
export function canNativeShareFiles(
  files: readonly File[],
  nav?: ShareNavigatorLike | null,
): boolean {
  if (!files || files.length === 0) {
    return false;
  }

  const targetNav =
    nav === undefined
      ? typeof navigator !== "undefined"
        ? (navigator as ShareNavigatorLike)
        : null
      : nav;

  if (
    !targetNav ||
    typeof targetNav.share !== "function" ||
    typeof targetNav.canShare !== "function"
  ) {
    return false;
  }

  try {
    return targetNav.canShare({ files: Array.from(files) }) === true;
  } catch {
    return false;
  }
}

/**
 * Shares exported files via navigator.share when supported, returning a typed
 * outcome so callers can fall back cleanly to download on "unsupported" or "error".
 */
export async function shareFilesWithFallback(
  payload: ShareFilesPayload,
  nav?: ShareNavigatorLike | null,
): Promise<ShareFilesOutcome> {
  const fileList = Array.from(payload.files);
  const targetNav =
    nav === undefined
      ? typeof navigator !== "undefined"
        ? (navigator as ShareNavigatorLike)
        : null
      : nav;

  if (!canNativeShareFiles(fileList, targetNav)) {
    return "unsupported";
  }

  const shareFn = targetNav?.share;
  if (typeof shareFn !== "function") {
    return "unsupported";
  }

  const shareData: ShareData = { files: fileList };
  if (payload.title !== undefined) {
    shareData.title = payload.title;
  }
  if (payload.text !== undefined) {
    shareData.text = payload.text;
  }

  try {
    await shareFn.call(targetNav, shareData);
    return "shared";
  } catch (error) {
    if (isAbortError(error)) {
      return "cancelled";
    }
    return "error";
  }
}

/**
 * Acquires a Screen Wake Lock during long exports/renders and automatically
 * re-acquires it when the document returns to the foreground until release() is called.
 * Safe no-op in unsupported browsers and Node/SSR environments; never throws.
 */
export async function acquireScreenWakeLock(): Promise<ScreenWakeLockHandle> {
  const navWithWakeLock =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { wakeLock?: WakeLockLike })
      : null;
  const wakeLockApi = navWithWakeLock?.wakeLock;

  if (!wakeLockApi || typeof wakeLockApi.request !== "function") {
    return {
      get active() {
        return false;
      },
      async release() {
        // No-op when Screen Wake Lock API is unavailable.
      },
    };
  }

  const doc = typeof document !== "undefined" ? document : null;
  let sentinel: WakeLockSentinelLike | null = null;
  let released = false;
  let inFlight: Promise<void> | null = null;

  const handleSentinelRelease = (): void => {
    sentinel = null;
  };

  const detachSentinelListener = (target: WakeLockSentinelLike | null): void => {
    if (!target || typeof target.removeEventListener !== "function") {
      return;
    }
    try {
      target.removeEventListener("release", handleSentinelRelease);
    } catch {
      // Ignore cleanup errors from browser-owned sentinels.
    }
  };

  const requestLock = (): Promise<void> => {
    if (released) {
      return Promise.resolve();
    }
    if (doc && doc.visibilityState === "hidden") {
      return Promise.resolve();
    }
    if (sentinel && sentinel.released !== true) {
      return Promise.resolve();
    }
    if (inFlight) {
      return inFlight;
    }

    inFlight = (async () => {
      try {
        const acquired = await wakeLockApi.request("screen");
        if (released) {
          try {
            await acquired.release();
          } catch {
            // Ignore release errors during late acquisition cleanup.
          }
          return;
        }
        detachSentinelListener(sentinel);
        sentinel = acquired;
        if (typeof acquired.addEventListener === "function") {
          acquired.addEventListener("release", handleSentinelRelease);
        }
      } catch {
        // Low-battery mode, background tab, or denied permission — gracefully ignore.
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  };

  const handleVisibilityChange = (): void => {
    if (!released && doc && doc.visibilityState === "visible") {
      void requestLock();
    }
  };

  if (doc && typeof doc.addEventListener === "function") {
    doc.addEventListener("visibilitychange", handleVisibilityChange);
  }

  await requestLock();

  return {
    get active(): boolean {
      return !released && sentinel !== null && sentinel.released !== true;
    },
    async release(): Promise<void> {
      if (released) {
        return;
      }
      released = true;

      if (doc && typeof doc.removeEventListener === "function") {
        try {
          doc.removeEventListener("visibilitychange", handleVisibilityChange);
        } catch {
          // Ignore listener removal errors.
        }
      }

      const pending = inFlight;
      const current = sentinel;
      sentinel = null;
      detachSentinelListener(current);

      if (current && current.released !== true) {
        try {
          await current.release();
        } catch {
          // Ignore release errors.
        }
      }

      if (pending) {
        try {
          await pending;
        } catch {
          // Ignore errors from in-flight acquisition.
        }
      }
    },
  };
}

function readInitialOnlineState(): boolean {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
}

const listeners = new Set<() => void>();
let currentSnapshot: PwaStateSnapshot = {
  canInstall: false,
  isInstalled: isStandaloneDisplayMode(),
  isIosSafari: detectIosSafari(),
  isOnline: readInitialOnlineState(),
  updateAvailable: false,
};

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let pendingReloadForUpdate = false;
let isReloadingForUpdate = false;
let attachedSwContainer: ServiceWorkerContainer | null = null;
let activeWindowRef: Window | null = null;
let activeTeardown: (() => void) | null = null;

function updateSnapshot(patch: Partial<PwaStateSnapshot>): void {
  const next: PwaStateSnapshot = {
    canInstall: patch.canInstall ?? currentSnapshot.canInstall,
    isInstalled: patch.isInstalled ?? currentSnapshot.isInstalled,
    isIosSafari: patch.isIosSafari ?? currentSnapshot.isIosSafari,
    isOnline: patch.isOnline ?? currentSnapshot.isOnline,
    updateAvailable: patch.updateAvailable ?? currentSnapshot.updateAvailable,
  };

  if (
    next.canInstall === currentSnapshot.canInstall &&
    next.isInstalled === currentSnapshot.isInstalled &&
    next.isIosSafari === currentSnapshot.isIosSafari &&
    next.isOnline === currentSnapshot.isOnline &&
    next.updateAvailable === currentSnapshot.updateAvailable
  ) {
    return;
  }

  currentSnapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Returns a referentially stable snapshot of current PWA install/network/update state.
 */
export function getPwaSnapshot(): PwaStateSnapshot {
  return currentSnapshot;
}

/**
 * Subscribes to PWA state changes (compatible with React useSyncExternalStore).
 */
export function subscribePwaState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Initializes global window listeners for install prompt, display-mode, and online state.
 * Idempotent for the same window instance; returns a teardown function.
 */
export function initPwaListeners(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  if (activeWindowRef === window && activeTeardown) {
    return activeTeardown;
  }

  if (activeTeardown) {
    activeTeardown();
  }

  const win = window;
  const installedNow = isStandaloneDisplayMode(win);
  updateSnapshot({
    isInstalled: installedNow,
    canInstall: installedNow ? false : deferredInstallPrompt !== null,
    isIosSafari: detectIosSafari(),
    isOnline: readInitialOnlineState(),
  });

  const handleBeforeInstallPrompt = (event: Event): void => {
    if (!isBeforeInstallPromptEvent(event)) {
      return;
    }
    event.preventDefault();
    deferredInstallPrompt = event;
    updateSnapshot({
      canInstall: !isStandaloneDisplayMode(win),
    });
  };

  const handleAppInstalled = (): void => {
    deferredInstallPrompt = null;
    updateSnapshot({
      canInstall: false,
      isInstalled: true,
    });
  };

  const handleOnline = (): void => {
    updateSnapshot({ isOnline: true });
  };

  const handleOffline = (): void => {
    updateSnapshot({ isOnline: false });
  };

  win.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  win.addEventListener("appinstalled", handleAppInstalled);
  win.addEventListener("online", handleOnline);
  win.addEventListener("offline", handleOffline);

  let displayModeQuery: MediaQueryListLike | null = null;
  const handleDisplayModeChange = (): void => {
    const nowInstalled = isStandaloneDisplayMode(win);
    updateSnapshot({
      isInstalled: nowInstalled,
      canInstall: nowInstalled ? false : deferredInstallPrompt !== null,
    });
  };

  if (typeof win.matchMedia === "function") {
    try {
      displayModeQuery = win.matchMedia("(display-mode: standalone)");
      if (typeof displayModeQuery.addEventListener === "function") {
        displayModeQuery.addEventListener("change", handleDisplayModeChange);
      } else if (typeof displayModeQuery.addListener === "function") {
        displayModeQuery.addListener(handleDisplayModeChange);
      }
    } catch {
      displayModeQuery = null;
    }
  }

  const teardown = (): void => {
    win.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    win.removeEventListener("appinstalled", handleAppInstalled);
    win.removeEventListener("online", handleOnline);
    win.removeEventListener("offline", handleOffline);

    if (displayModeQuery) {
      if (typeof displayModeQuery.removeEventListener === "function") {
        displayModeQuery.removeEventListener("change", handleDisplayModeChange);
      } else if (typeof displayModeQuery.removeListener === "function") {
        displayModeQuery.removeListener(handleDisplayModeChange);
      }
    }

    if (activeWindowRef === win) {
      activeWindowRef = null;
      activeTeardown = null;
    }
  };

  activeWindowRef = win;
  activeTeardown = teardown;
  return teardown;
}

/**
 * Triggers the deferred browser install prompt when available.
 */
export async function promptPwaInstall(): Promise<PwaInstallOutcome> {
  const promptEvent = deferredInstallPrompt;
  if (!promptEvent) {
    return "unavailable";
  }

  deferredInstallPrompt = null;
  updateSnapshot({ canInstall: false });

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      updateSnapshot({ isInstalled: true, canInstall: false });
      return "accepted";
    }
    return "dismissed";
  } catch {
    return "dismissed";
  }
}

/**
 * Registers the subpath-safe OpenHouse Studio service worker (`./sw.js`).
 * Surfaces updates cleanly via `updateAvailable` without forcing mid-render reloads.
 */
export async function registerOpenHouseServiceWorker(
  swUrl = "./sw.js",
): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !navigator.serviceWorker ||
    typeof navigator.serviceWorker.register !== "function"
  ) {
    return null;
  }

  const container = navigator.serviceWorker;

  if (attachedSwContainer !== container && typeof container.addEventListener === "function") {
    attachedSwContainer = container;
    container.addEventListener("controllerchange", () => {
      if (!pendingReloadForUpdate || isReloadingForUpdate) {
        return;
      }
      isReloadingForUpdate = true;
      pendingReloadForUpdate = false;
      if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
        window.location.reload();
      }
    });
  }

  try {
    const registration = await container.register(swUrl, { scope: "./" });
    swRegistration = registration;

    if (registration.waiting && container.controller) {
      updateSnapshot({ updateAvailable: true });
    }

    if (typeof registration.addEventListener === "function") {
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing || typeof installing.addEventListener !== "function") {
          return;
        }
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && container.controller) {
            updateSnapshot({ updateAvailable: true });
          }
        });
      });
    }

    return registration;
  } catch {
    return null;
  }
}

/**
 * Promotes a waiting service worker via SKIP_WAITING and reloads once it takes control.
 */
export async function applyPwaUpdate(): Promise<boolean> {
  const waiting = swRegistration?.waiting;
  if (!waiting) {
    return false;
  }

  pendingReloadForUpdate = true;
  updateSnapshot({ updateAvailable: false });
  try {
    waiting.postMessage({ type: "SKIP_WAITING" });
    return true;
  } catch {
    pendingReloadForUpdate = false;
    return false;
  }
}

/**
 * React hook exposing reactive PWA installation, network, and service worker update state.
 */
export function usePwaStatus(): PwaStatus {
  const snapshot = useSyncExternalStore(
    subscribePwaState,
    getPwaSnapshot,
    getPwaSnapshot,
  );

  useEffect(() => {
    initPwaListeners();
  }, []);

  return {
    ...snapshot,
    promptInstall: promptPwaInstall,
    applyUpdate: applyPwaUpdate,
  };
}
