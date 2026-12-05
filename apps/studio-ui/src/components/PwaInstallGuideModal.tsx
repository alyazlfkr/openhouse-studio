import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Share, Smartphone, SquarePlus, X } from "lucide-react";
import { useAnimatedMount } from "../lib/motion.ts";

export interface PwaInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  uiLanguage: "en" | "id";
}

export function PwaInstallGuideModal({
  open,
  onClose,
  uiLanguage,
}: PwaInstallGuideModalProps) {
  const { shouldRender, phase } = useAnimatedMount(open, 210);
  const isId = uiLanguage === "id";

  useEffect(() => {
    if (!shouldRender || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!shouldRender) return null;

  const steps = isId
    ? [
        {
          num: "1",
          icon: Share,
          title: "Ketuk ikon Bagikan (Share)",
          desc: "Cari ikon kotak dengan panah ke atas di bilah bawah Safari (iPhone) atau bilah atas (iPad).",
        },
        {
          num: "2",
          icon: SquarePlus,
          title: 'Pilih "Tambahkan ke Layar Utama"',
          desc: 'Gulir menu bagikan ke bawah, ketuk "Tambahkan ke Layar Utama", lalu konfirmasi "Tambah".',
        },
        {
          num: "3",
          icon: Smartphone,
          title: "Buka dari Layar Utama",
          desc: "Jalankan OpenHouse Studio layar penuh dengan akses cepat dan editor lokal yang tetap aktif offline.",
        },
      ]
    : [
        {
          num: "1",
          icon: Share,
          title: "Tap the Share icon",
          desc: "Find the square with an upward arrow in Safari's bottom toolbar (iPhone) or top toolbar (iPad).",
        },
        {
          num: "2",
          icon: SquarePlus,
          title: 'Select "Add to Home Screen"',
          desc: 'Scroll down the share sheet, tap "Add to Home Screen", then tap "Add" to confirm.',
        },
        {
          num: "3",
          icon: Smartphone,
          title: "Open from Home Screen",
          desc: "Launch OpenHouse Studio fullscreen right from your home screen with offline local editing.",
        },
      ];

  const modalContent = (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center overscroll-contain motion-backdrop"
      data-phase={phase}
      style={{
        background: "rgba(24, 24, 27, 0.36)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        paddingTop: "calc(16px + env(safe-area-inset-top, 0px))",
        paddingRight: "calc(16px + env(safe-area-inset-right, 0px))",
        paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
        paddingLeft: "calc(16px + env(safe-area-inset-left, 0px))",
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="neu-raised motion-modal w-full max-w-[440px] max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-5"
        data-phase={phase}
        style={{ background: "var(--bg-chassis)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="neu-raised-sm w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent-ink-on-soft)",
              }}
              aria-hidden="true"
            >
              <Smartphone size={19} strokeWidth={2} />
            </span>
            <div className="space-y-1 min-w-0">
              <h2
                id="pwa-install-guide-title"
                className="font-display text-xl font-semibold leading-tight m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {isId ? "Instal di iPhone / iPad" : "Install on iPhone / iPad"}
              </h2>
              <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                {isId
                  ? "Tambahkan OpenHouse Studio ke layar utama lewat Safari."
                  : "Add OpenHouse Studio to your home screen via Safari."}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] p-0"
            onClick={onClose}
            aria-label={isId ? "Tutup panduan instalasi" : "Close install guide"}
          >
            <X size={17} strokeWidth={2} />
          </button>
        </div>

        <ol className="list-none p-0 m-0 space-y-3">
          {steps.map((step) => {
            const StepIcon = step.icon;
            return (
              <li
                key={step.num}
                className="neu-raised-sm p-3.5 sm:p-4 flex items-start gap-3.5"
                style={{ borderRadius: "var(--radius-md)" }}
              >
                <span
                  className="font-mono-tabular text-xs font-bold w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    background: "var(--accent-primary)",
                    color: "var(--accent-on-solid)",
                  }}
                  aria-hidden="true"
                >
                  {step.num}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <StepIcon
                      size={16}
                      strokeWidth={2}
                      className="shrink-0"
                      style={{ color: "var(--accent-primary)" }}
                      aria-hidden="true"
                    />
                    <p
                      className="text-sm font-semibold m-0 leading-snug"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {step.title}
                    </p>
                  </div>
                  <p
                    className="text-xs sm:text-sm m-0 leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {step.desc}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            className="neu-keycap-primary w-full sm:w-auto min-h-[44px]"
            onClick={onClose}
          >
            <span>{isId ? "Mengerti" : "Got it"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
