import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, X, Loader2, ImageUp } from "lucide-react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { lookupFoodByBarcode, type OnlineFoodResult } from "../lib/foodSearch";

export function BarcodeScannerModal({
  onProductFound,
  onClose,
}: {
  onProductFound: (product: OnlineFoodResult) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lookupInFlightRef = useRef(false);

  const [manualCode, setManualCode] = useState("");
  const [statusMsg, setStatusMsg] = useState<string>("Starting camera…");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(true);

  const stopCamera = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      /* ignore */
    }
    controlsRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current?.srcObject) {
      const src = videoRef.current.srcObject as MediaStream | null;
      src?.getTracks?.().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
  };

  const handleBarcodeLookup = async (code: string) => {
    const clean = code.replace(/\D/g, "");
    if (lookupInFlightRef.current || clean.length < 6) return;
    lookupInFlightRef.current = true;
    setLoadingLookup(true);
    setErrorMsg(null);
    setStatusMsg(`Looking up barcode ${clean}…`);
    const { product, error } = await lookupFoodByBarcode(clean);
    lookupInFlightRef.current = false;
    setLoadingLookup(false);
    if (product) {
      stopCamera();
      onProductFound(product);
      return;
    }
    setErrorMsg(error || "Product not found.");
    setStatusMsg("Align the barcode inside the frame, scan a photo, or enter digits manually.");
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setLoadingLookup(true);
    setStatusMsg("Reading barcode from photo…");
    const objectUrl = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(objectUrl);
      const raw = result?.getText?.() ?? "";
      setLoadingLookup(false);
      if (raw.replace(/\D/g, "").length >= 6) {
        await handleBarcodeLookup(raw);
      } else {
        setErrorMsg("Could not find a valid barcode in that photo. Try a clearer close-up or enter it manually.");
        setStatusMsg("Point camera at barcode, scan a photo, or enter digits manually.");
      }
    } catch {
      setLoadingLookup(false);
      setErrorMsg("No barcode detected in that photo. Try closer, brighter lighting or enter the digits below.");
      setStatusMsg("Point camera at barcode, scan a photo, or enter digits manually.");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  useEffect(() => {
    let active = true;

    const start = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraSupported(false);
        setErrorMsg("Live camera access is unavailable in this browser. Use Scan from Photo or enter the barcode below.");
        setStatusMsg("Ready for photo scan or manual lookup.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach(t => t.stop());
          streamRef.current = null;
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});

        const reader = new BrowserMultiFormatReader();
        setStatusMsg("Align the barcode inside the frame…");

        const controls = await reader.decodeFromStream(
          stream,
          videoEl,
          (result, _err) => {
            if (!active || !result || lookupInFlightRef.current) return;
            const text = result.getText?.() ?? "";
            if (text.replace(/\D/g, "").length >= 6) {
              void handleBarcodeLookup(text);
            }
          }
        );

        if (!active) {
          controls.stop();
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        controlsRef.current = controls;
      } catch {
        if (!active) return;
        setCameraSupported(false);
        setErrorMsg("Camera permission denied or unavailable. Use Scan from Photo or enter the barcode digits below.");
        setStatusMsg("Ready for photo scan or manual lookup.");
      }
    };

    void start();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  const node = (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] p-5 space-y-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={16} className="text-[var(--accent-tint-fg)]" />
            <h3 className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD]">
              Scan Barcode
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close barcode scanner"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
          >
            <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        {cameraSupported && (
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-[var(--divider)]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 rounded-xl border-2 border-[var(--accent-primary)]/30 pointer-events-none" />
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] flex items-center gap-2 min-w-0">
            {loadingLookup && <Loader2 size={13} className="animate-spin text-[#76ABAE] flex-shrink-0" />}
            <span className="truncate">{statusMsg}</span>
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelect}
            className="hidden"
          />
          <button
            type="button"
            disabled={loadingLookup}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] flex-shrink-0 active:scale-[0.97] disabled:opacity-40"
          >
            <ImageUp size={13} className="text-[#76ABAE]" />
            Scan from Photo
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[var(--warning-tint)] border border-[var(--warning)]/30 text-xs font-semibold text-[var(--warning)]">
            {errorMsg}
          </div>
        )}

        <div className="pt-2 border-t border-[var(--divider)] space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Manual Barcode Lookup
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              placeholder="e.g. 0016000275287"
              value={manualCode}
              onChange={e => setManualCode(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && manualCode.trim()) void handleBarcodeLookup(manualCode.trim());
              }}
              className="flex-1 rounded-xl px-3.5 py-2 text-base md:text-sm tabular-nums outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
            />
            <button
              type="button"
              disabled={loadingLookup || manualCode.replace(/\D/g, "").length < 6}
              onClick={() => void handleBarcodeLookup(manualCode.trim())}
              className="px-4 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white disabled:opacity-40"
            >
              Find
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}
