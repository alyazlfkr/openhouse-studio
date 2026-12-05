import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acquireScreenWakeLock,
  applyPwaUpdate,
  canNativeShareFiles,
  detectIosSafari,
  getPwaSnapshot,
  initPwaListeners,
  isStandaloneDisplayMode,
  promptPwaInstall,
  registerOpenHouseServiceWorker,
  shareFilesWithFallback,
  subscribePwaState,
  type BeforeInstallPromptEvent,
  type ShareNavigatorLike,
} from "../src/lib/pwa.ts";
import {
  buildServiceWorkerManifest,
  generateServiceWorkerSource,
  shouldPrecacheAsset,
} from "../vite.config.ts";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const studioUiDir = path.resolve(testsDir, "..");
const publicDir = path.join(studioUiDir, "public");

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface PngHeaderInfo {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
}

function readPngHeader(filePath: string): PngHeaderInfo {
  const bytes = readFileSync(filePath);
  expect(bytes.length).toBeGreaterThanOrEqual(26);
  expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(bytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes.readUInt8(24),
    colorType: bytes.readUInt8(25),
  };
}

class FakeEventTarget {
  private readonly handlers = new Map<string, Set<(event: Event) => void>>();

  addEventListener(type: string, listener: (event: Event) => void): void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: Event) => void): void {
    this.handlers.get(type)?.delete(listener);
  }

  dispatch(type: string, event: Event = new Event(type)): void {
    const set = this.handlers.get(type);
    if (!set) {
      return;
    }
    for (const listener of Array.from(set)) {
      listener(event);
    }
  }

  listenerCount(type: string): number {
    return this.handlers.get(type)?.size ?? 0;
  }
}

const activeTempDirs: string[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  while (activeTempDirs.length > 0) {
    const dir = activeTempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("detectIosSafari", () => {
  it("returns true for Safari on iPhone, iPad, iPod, and iPadOS desktop-class Safari", () => {
    const iphoneSafari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
    const ipadSafari =
      "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
    const ipodSafari =
      "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1";
    const ipadOsDesktopSafari =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

    expect(detectIosSafari(iphoneSafari, 5)).toBe(true);
    expect(detectIosSafari(ipadSafari, 5)).toBe(true);
    expect(detectIosSafari(ipodSafari, 5)).toBe(true);
    expect(detectIosSafari(ipadOsDesktopSafari, 5)).toBe(true);
  });

  it("returns false for Chrome/Firefox/Edge/in-app browsers on iOS", () => {
    const iosChrome =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1";
    const iosFirefox =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/604.1";
    const iosEdge =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/125.0.2535.60 Mobile/15E148 Safari/605.1.15";
    const iosInstagram =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 Instagram 331.0.0.23.91 Safari/604.1";

    expect(detectIosSafari(iosChrome, 5)).toBe(false);
    expect(detectIosSafari(iosFirefox, 5)).toBe(false);
    expect(detectIosSafari(iosEdge, 5)).toBe(false);
    expect(detectIosSafari(iosInstagram, 5)).toBe(false);
  });

  it("returns false for Android Chrome, desktop browsers, and Node/SSR defaults", () => {
    const androidChrome =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
    const desktopMacSafari =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
    const desktopWinChrome =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

    expect(detectIosSafari(androidChrome, 5)).toBe(false);
    expect(detectIosSafari(desktopMacSafari, 0)).toBe(false);
    expect(detectIosSafari(desktopWinChrome, 0)).toBe(false);
    expect(detectIosSafari("", 0)).toBe(false);
    expect(detectIosSafari()).toBe(false);
  });
});

describe("isStandaloneDisplayMode", () => {
  it("returns false in Node/SSR environment by default", () => {
    expect(isStandaloneDisplayMode()).toBe(false);
    expect(isStandaloneDisplayMode(null, null)).toBe(false);
  });

  it("returns true when matchMedia('(display-mode: standalone)') matches", () => {
    const mockWin = {
      matchMedia: (query: string) =>
        ({
          matches: query === "(display-mode: standalone)",
        }) as MediaQueryList,
    };
    expect(isStandaloneDisplayMode(mockWin, {})).toBe(true);
  });

  it("returns true when iOS navigator.standalone is true", () => {
    const mockWin = {
      matchMedia: () => ({ matches: false }) as MediaQueryList,
    };
    expect(isStandaloneDisplayMode(mockWin, { standalone: true })).toBe(true);
    expect(isStandaloneDisplayMode(mockWin, { standalone: false })).toBe(false);
  });

  it("returns false gracefully if matchMedia throws", () => {
    const mockWin = {
      matchMedia: () => {
        throw new Error("Unsupported query");
      },
    };
    expect(isStandaloneDisplayMode(mockWin, {})).toBe(false);
  });
});

describe("canNativeShareFiles & shareFilesWithFallback", () => {
  const sampleFile = new File(["demo-mp4-bytes"], "openhouse-reel.mp4", {
    type: "video/mp4",
  });

  it("returns false / unsupported when files are empty or API is unavailable", async () => {
    expect(canNativeShareFiles([], { canShare: () => true, share: async () => {} })).toBe(false);
    expect(canNativeShareFiles([sampleFile], null)).toBe(false);
    expect(canNativeShareFiles([sampleFile], {})).toBe(false);
    expect(canNativeShareFiles([sampleFile], { canShare: () => false, share: async () => {} })).toBe(
      false,
    );
    expect(
      canNativeShareFiles([sampleFile], {
        canShare: () => {
          throw new TypeError("Unsupported payload");
        },
        share: async () => {},
      }),
    ).toBe(false);

    expect(await shareFilesWithFallback({ files: [] }, null)).toBe("unsupported");
    expect(await shareFilesWithFallback({ files: [sampleFile] }, {})).toBe("unsupported");
    expect(
      await shareFilesWithFallback(
        { files: [sampleFile], title: "Villa Reel" },
        { canShare: () => false, share: async () => {} },
      ),
    ).toBe("unsupported");
  });

  it("calls navigator.share and returns 'shared' on success", async () => {
    const canShare = vi.fn((_data?: ShareData) => true);
    const share = vi.fn(async (_data?: ShareData) => undefined);
    const nav: ShareNavigatorLike = { canShare, share };

    expect(canNativeShareFiles([sampleFile], nav)).toBe(true);
    const outcome = await shareFilesWithFallback(
      {
        files: [sampleFile],
        title: "OpenHouse Studio Reel",
        text: "Ready to post on Instagram Reels.",
      },
      nav,
    );

    expect(outcome).toBe("shared");
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({
      files: [sampleFile],
      title: "OpenHouse Studio Reel",
      text: "Ready to post on Instagram Reels.",
    });
  });

  it("returns 'cancelled' when user aborts share sheet (AbortError)", async () => {
    const abortErr = new DOMException("Share canceled", "AbortError");
    const nav: ShareNavigatorLike = {
      canShare: () => true,
      share: async () => {
        throw abortErr;
      },
    };

    expect(await shareFilesWithFallback({ files: [sampleFile] }, nav)).toBe("cancelled");
  });

  it("returns 'error' for non-abort share failures", async () => {
    const nav: ShareNavigatorLike = {
      canShare: () => true,
      share: async () => {
        throw new DOMException("Permission denied", "NotAllowedError");
      },
    };

    expect(await shareFilesWithFallback({ files: [sampleFile] }, nav)).toBe("error");
  });
});

describe("acquireScreenWakeLock", () => {
  it("degrades gracefully as a no-op when navigator.wakeLock is missing", async () => {
    const handle = await acquireScreenWakeLock();
    expect(handle.active).toBe(false);
    await expect(handle.release()).resolves.toBeUndefined();
    expect(handle.active).toBe(false);
  });

  it("acquires wake lock, re-acquires on visibilitychange, and cleans up on release", async () => {
    const docTarget = new FakeEventTarget();
    let visibilityState: DocumentVisibilityState = "visible";

    const mockDoc = {
      get visibilityState() {
        return visibilityState;
      },
      addEventListener: docTarget.addEventListener.bind(docTarget),
      removeEventListener: docTarget.removeEventListener.bind(docTarget),
    };

    interface MockSentinel {
      released: boolean;
      release: ReturnType<typeof vi.fn>;
      addEventListener: (type: "release", fn: () => void) => void;
      removeEventListener: (type: "release", fn: () => void) => void;
      simulateBrowserDrop: () => void;
    }

    const createdSentinels: MockSentinel[] = [];
    const makeSentinel = (): MockSentinel => {
      const target = new FakeEventTarget();
      const sentinel: MockSentinel = {
        released: false,
        release: vi.fn(async () => {
          sentinel.released = true;
        }),
        addEventListener: (type, fn) => target.addEventListener(type, fn),
        removeEventListener: (type, fn) => target.removeEventListener(type, fn),
        simulateBrowserDrop: () => {
          sentinel.released = true;
          target.dispatch("release");
        },
      };
      createdSentinels.push(sentinel);
      return sentinel;
    };

    const request = vi.fn(async (_type: "screen") => makeSentinel());
    vi.stubGlobal("document", mockDoc);
    vi.stubGlobal("navigator", { wakeLock: { request } });

    const lock = await acquireScreenWakeLock();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("screen");
    expect(lock.active).toBe(true);
    expect(docTarget.listenerCount("visibilitychange")).toBe(1);

    // Tab moves to background; OS drops wake lock
    visibilityState = "hidden";
    createdSentinels[0].simulateBrowserDrop();
    docTarget.dispatch("visibilitychange");
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(lock.active).toBe(false);

    // Tab returns to foreground; lock re-acquires automatically
    visibilityState = "visible";
    docTarget.dispatch("visibilitychange");
    await Promise.resolve();
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
    expect(lock.active).toBe(true);

    // Release cleans up listener and releases current sentinel idempotently
    await lock.release();
    expect(createdSentinels[1].release).toHaveBeenCalledTimes(1);
    expect(docTarget.listenerCount("visibilitychange")).toBe(0);
    expect(lock.active).toBe(false);

    await lock.release();
    expect(createdSentinels[1].release).toHaveBeenCalledTimes(1);

    // Further visibility events must not re-acquire
    docTarget.dispatch("visibilitychange");
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("releases a late-resolving sentinel if release() is called mid-request", async () => {
    type LateSentinel = { released: boolean; release: () => Promise<void> };
    const deferred: { resolve: ((value: LateSentinel) => void) | null } = { resolve: null };
    const lateRelease = vi.fn(async () => undefined);
    const request = vi.fn(
      () =>
        new Promise<LateSentinel>((resolve) => {
          deferred.resolve = resolve;
        }),
    );

    const docTarget = new FakeEventTarget();
    const mutableDoc = {
      visibilityState: "hidden" as DocumentVisibilityState,
      addEventListener: docTarget.addEventListener.bind(docTarget),
      removeEventListener: docTarget.removeEventListener.bind(docTarget),
    };
    vi.stubGlobal("document", mutableDoc);
    vi.stubGlobal("navigator", { wakeLock: { request } });

    const lock = await acquireScreenWakeLock();
    expect(request).toHaveBeenCalledTimes(0);

    mutableDoc.visibilityState = "visible";
    docTarget.dispatch("visibilitychange");
    expect(request).toHaveBeenCalledTimes(1);

    const releasePromise = lock.release();
    deferred.resolve?.({ released: false, release: lateRelease });
    await releasePromise;
    expect(lateRelease).toHaveBeenCalledTimes(1);
    expect(lock.active).toBe(false);
  });

  it("swallows request() rejection without throwing", async () => {
    vi.stubGlobal("navigator", {
      wakeLock: {
        request: vi.fn(async () => {
          throw new Error("Low battery");
        }),
      },
    });
    const lock = await acquireScreenWakeLock();
    expect(lock.active).toBe(false);
    await expect(lock.release()).resolves.toBeUndefined();
  });
});

describe("PWA state store & service worker registration", () => {
  it("returns a referentially stable snapshot and supports install + update flows", async () => {
    const firstSnap = getPwaSnapshot();
    expect(getPwaSnapshot()).toBe(firstSnap);

    const winTarget = new FakeEventTarget();
    const reload = vi.fn();
    const mockWin = {
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      matchMedia: () =>
        ({
          matches: false,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
      location: { reload },
    };

    const swContainerTarget = new FakeEventTarget();
    const registrationTarget = new FakeEventTarget();
    const installingTarget = new FakeEventTarget();
    const postMessage = vi.fn();

    const installingWorker = {
      state: "installing",
      postMessage,
      addEventListener: installingTarget.addEventListener.bind(installingTarget),
    };
    const mockRegistration = {
      waiting: null as null | { postMessage: (msg: unknown) => void },
      installing: installingWorker,
      addEventListener: registrationTarget.addEventListener.bind(registrationTarget),
    };
    const register = vi.fn(async () => mockRegistration);
    const swContainer = {
      controller: { state: "activated" },
      register,
      addEventListener: swContainerTarget.addEventListener.bind(swContainerTarget),
    };

    vi.stubGlobal("window", mockWin);
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Safari/537.36",
      onLine: true,
      serviceWorker: swContainer,
    });

    const onChange = vi.fn();
    const unsubscribe = subscribePwaState(onChange);
    const teardown = initPwaListeners();

    // Online / offline tracking
    winTarget.dispatch("offline");
    expect(getPwaSnapshot().isOnline).toBe(false);
    winTarget.dispatch("online");
    expect(getPwaSnapshot().isOnline).toBe(true);

    // beforeinstallprompt capture + promptPwaInstall
    const promptSpy = vi.fn(async () => undefined);
    const installEvent = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      platforms: ["web"],
      prompt: promptSpy,
      userChoice: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
    }) as BeforeInstallPromptEvent;

    winTarget.dispatch("beforeinstallprompt", installEvent);
    expect(installEvent.defaultPrevented).toBe(true);
    expect(getPwaSnapshot().canInstall).toBe(true);

    const outcome = await promptPwaInstall();
    expect(outcome).toBe("accepted");
    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(getPwaSnapshot().canInstall).toBe(false);
    expect(getPwaSnapshot().isInstalled).toBe(true);

    // Service worker registration + polite update flow
    const reg = await registerOpenHouseServiceWorker();
    expect(reg).toBe(mockRegistration);
    expect(register).toHaveBeenCalledWith("./sw.js", { scope: "./" });

    registrationTarget.dispatch("updatefound");
    installingWorker.state = "installed";
    mockRegistration.waiting = { postMessage };
    installingTarget.dispatch("statechange");
    expect(getPwaSnapshot().updateAvailable).toBe(true);
    expect(reload).not.toHaveBeenCalled();

    const applied = await applyPwaUpdate();
    expect(applied).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(getPwaSnapshot().updateAvailable).toBe(false);

    swContainerTarget.dispatch("controllerchange");
    expect(reload).toHaveBeenCalledTimes(1);

    expect(onChange).toHaveBeenCalled();
    teardown();
    unsubscribe();
  });

  it("does not surface updateAvailable on first-ever service worker install (no controller)", async () => {
    const registrationTarget = new FakeEventTarget();
    const installingTarget = new FakeEventTarget();
    const installingWorker = {
      state: "installing",
      addEventListener: installingTarget.addEventListener.bind(installingTarget),
    };
    const mockRegistration = {
      waiting: null,
      installing: installingWorker,
      addEventListener: registrationTarget.addEventListener.bind(registrationTarget),
    };

    vi.stubGlobal("window", { location: { reload: vi.fn() } });
    vi.stubGlobal("navigator", {
      serviceWorker: {
        controller: null,
        register: vi.fn(async () => mockRegistration),
        addEventListener: vi.fn(),
      },
    });

    await registerOpenHouseServiceWorker();
    registrationTarget.dispatch("updatefound");
    installingWorker.state = "installed";
    installingTarget.dispatch("statechange");
    expect(getPwaSnapshot().updateAvailable).toBe(false);
  });
});

describe("manifest.webmanifest, index.html, and generated PNG PWA icons", () => {
  it("has valid subpath-safe manifest.webmanifest covering all OpenHouse Studio modes", () => {
    const manifestPath = path.join(publicDir, "manifest.webmanifest");
    expect(existsSync(manifestPath)).toBe(true);

    const raw = readFileSync(manifestPath, "utf8");
    const manifest = JSON.parse(raw) as {
      id: string;
      name: string;
      short_name: string;
      description: string;
      start_url: string;
      scope: string;
      display: string;
      orientation: string;
      background_color: string;
      theme_color: string;
      categories: string[];
      icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
    };

    expect(manifest.id).toBe("./");
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
    expect(manifest.name).toBe("OpenHouse Studio");
    expect(manifest.short_name).toBe("OpenHouse");
    expect(manifest.display).toBe("standalone");
    expect(manifest.orientation).toBe("any");
    expect(manifest.background_color).toBe("#F2F1ED");
    expect(manifest.theme_color).toBe("#C4411D");
    expect(manifest.categories).toEqual(["productivity", "business", "photo", "utilities"]);

    expect(manifest.description).toMatch(/video reels/i);
    expect(manifest.description).toMatch(/carousel/i);
    expect(manifest.description).toMatch(/e-brochures/i);
    expect(manifest.description).toMatch(/single property flyers/i);

    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        { src: "./pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "./pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        {
          src: "./pwa-maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
        { src: "./favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      ]),
    );

    for (const icon of manifest.icons) {
      expect(icon.src.startsWith("./")).toBe(true);
      const iconPath = path.join(publicDir, icon.src.slice(2));
      expect(existsSync(iconPath)).toBe(true);
    }
  });

  it("provides all 4 PNG icons with exact dimensions and expected alpha modes", () => {
    const pwa192 = readPngHeader(path.join(publicDir, "pwa-192.png"));
    expect(pwa192.width).toBe(192);
    expect(pwa192.height).toBe(192);
    expect(pwa192.colorType).toBe(6); // RGBA rounded corners

    const pwa512 = readPngHeader(path.join(publicDir, "pwa-512.png"));
    expect(pwa512.width).toBe(512);
    expect(pwa512.height).toBe(512);
    expect(pwa512.colorType).toBe(6); // RGBA rounded corners

    const maskable = readPngHeader(path.join(publicDir, "pwa-maskable-512.png"));
    expect(maskable.width).toBe(512);
    expect(maskable.height).toBe(512);
    expect(maskable.colorType).toBe(2); // Opaque full-bleed RGB

    const appleTouch = readPngHeader(path.join(publicDir, "apple-touch-icon.png"));
    expect(appleTouch.width).toBe(180);
    expect(appleTouch.height).toBe(180);
    expect(appleTouch.colorType).toBe(2); // Opaque full-bleed RGB (no transparent corners for iOS)
  });

  it("configures subpath-safe favicon, manifest, viewport-fit=cover, and mobile meta tags in index.html", () => {
    const html = readFileSync(path.join(studioUiDir, "index.html"), "utf8");
    expect(html).toContain('href="./favicon.svg"');
    expect(html).not.toContain('href="/favicon.svg"');
    expect(html).toContain("width=device-width, initial-scale=1.0, viewport-fit=cover");
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png" />',
    );
    expect(html).toContain('<meta name="description"');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="default" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="OpenHouse" />');
  });
});

describe("openhousePwaServiceWorkerPlugin helpers", () => {
  it("precaches JS, CSS, latin woff2, and unprefixed woff2 while skipping non-latin fonts and legacy woff", () => {
    expect(shouldPrecacheAsset("index-Dd9lGbWY.js")).toBe(true);
    expect(shouldPrecacheAsset("index-CUQgwVWg.css")).toBe(true);
    expect(shouldPrecacheAsset("cormorant-latin-wght-normal-D7itQ8IL.woff2")).toBe(true);
    expect(shouldPrecacheAsset("cormorant-latin-ext-wght-normal-Bzx46pNl.woff2")).toBe(true);
    expect(shouldPrecacheAsset("brand-display-regular.woff2")).toBe(true);

    expect(shouldPrecacheAsset("cormorant-cyrillic-wght-normal-C1_dtFTU.woff2")).toBe(false);
    expect(shouldPrecacheAsset("cormorant-cyrillic-ext-wght-normal-Bbszbot-.woff2")).toBe(false);
    expect(shouldPrecacheAsset("jetbrains-mono-greek-wght-normal-Bw9x6K1M.woff2")).toBe(false);
    expect(shouldPrecacheAsset("outfit-vietnamese-wght-normal-abc123.woff2")).toBe(false);
    expect(shouldPrecacheAsset("instrument-serif-latin-400-normal-BVbkICAY.woff")).toBe(false);
    expect(shouldPrecacheAsset("demo-villa-01.jpg")).toBe(false);
  });

  it("emits a deterministic, syntactically valid, subpath-safe sw.js", () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "openhouse-sw-test-"));
    activeTempDirs.push(tmpDir);
    const assetsDir = path.join(tmpDir, "assets");
    mkdirSync(assetsDir, { recursive: true });

    writeFileSync(path.join(tmpDir, "index.html"), "<!doctype html><html></html>");
    writeFileSync(path.join(tmpDir, "manifest.webmanifest"), "{}");
    writeFileSync(path.join(tmpDir, "favicon.svg"), "<svg/>");
    writeFileSync(path.join(tmpDir, "pwa-192.png"), "png192");
    writeFileSync(path.join(tmpDir, "pwa-512.png"), "png512");
    writeFileSync(path.join(tmpDir, "apple-touch-icon.png"), "apple");
    writeFileSync(path.join(assetsDir, "index-abc123.js"), "console.log('ok');");
    writeFileSync(path.join(assetsDir, "index-abc123.css"), "body{}");
    writeFileSync(path.join(assetsDir, "outfit-latin-wght-normal-1.woff2"), "font");
    writeFileSync(path.join(assetsDir, "cormorant-cyrillic-wght-normal-1.woff2"), "font");

    const m1 = buildServiceWorkerManifest(tmpDir);
    const m2 = buildServiceWorkerManifest(tmpDir);
    expect(m1.buildHash).toBe(m2.buildHash);
    expect(m1.cacheName).toBe(`openhouse-studio-${m1.buildHash}`);
    expect(m1.precacheUrls).toEqual([
      "./",
      "./index.html",
      "./manifest.webmanifest",
      "./favicon.svg",
      "./pwa-192.png",
      "./pwa-512.png",
      "./apple-touch-icon.png",
      "./assets/index-abc123.css",
      "./assets/index-abc123.js",
      "./assets/outfit-latin-wght-normal-1.woff2",
    ]);

    const swSource = generateServiceWorkerSource(m1);
    // Validate syntactically parseable JavaScript
    expect(() => new Function(swSource)).not.toThrow();
    expect(swSource).toContain('CACHE_PREFIX = "openhouse-studio-"');
    expect(swSource).toContain("SKIP_WAITING");
    expect(swSource).toContain("self.clients.claim()");
    expect(swSource).toContain('request.headers.has("range")');
    expect(swSource).toContain("url.origin !== self.location.origin");
    expect(swSource).toContain('request.mode === "navigate"');

    // Hash updates deterministically when bundle size changes
    writeFileSync(path.join(assetsDir, "index-abc123.js"), "console.log('updated bundle');");
    const m3 = buildServiceWorkerManifest(tmpDir);
    expect(m3.buildHash).not.toBe(m1.buildHash);
  });
});
