import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, X, Loader2 } from "lucide-react";
import { lookupFoodByBarcode, type OnlineFoodResult } from "../lib/foodSearch";

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<{ rawValue?: string }[]>;
}

export function BarcodeScannerModal({
  onProductFound,
  onClose,
}: {
  onProductFound: (product: OnlineFoodResult) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [statusMsg, setStatusMsg] = useState<string>("Starting camera…");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(true);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };

  const handleBarcodeLookup = async (code: string) => {
    if (loadingLookup) return;
    setLoadingLookup(true);
    setErrorMsg(null);
    setStatusMsg(`Looking up barcode ${code}…`);
    const { product, error } = await lookupFoodByBarcode(code);
    setLoadingLookup(false);
    if (product) {
      stopCamera();
      onProductFound(product);
      return;
    }
    setErrorMsg(error || "Product not found.");
    setStatusMsg("Point camera at barcode or enter digits manually.");
  };

  useEffect(() => {
    let active = true;
    let rafId = 0;

    const start = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraSupported(false);
        setErrorMsg("Camera access is not available on this device/browser. Enter the barcode below.");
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
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;

        if (!BarcodeDetectorCtor) {
          setStatusMsg("Live camera preview ready — enter the barcode digits below (native BarcodeDetector unavailable in this browser).");
          return;
        }

        const detector = new BarcodeDetectorCtor({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"],
        });
        setStatusMsg("Align the barcode inside the frame…");

        let lastScanAt = 0;
        const scanLoop = async (ts: number) => {
          if (!active) return;
          if (ts - lastScanAt > 350 && videoRef.current && videoRef.current.readyState >= 2) {
            lastScanAt = ts;
            try {
              const codes = await detector.detect(videoRef.current);
              const hit = codes.find(c => c.rawValue && c.rawValue.length >= 6)?.rawValue;
              if (hit) {
                await handleBarcodeLookup(hit);
                return;
              }
            } catch {
              // ignore transient decode frame errors
            }
          }
          rafId = window.requestAnimationFrame(scanLoop);
        };
        rafId = window.requestAnimationFrame(scanLoop);
      } catch {
        if (!active) return;
        setCameraSupported(false);
        setErrorMsg("Camera permission denied or unavailable. Enter the barcode number below instead.");
      }
    };

    start();
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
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
            <Camera size={16} className="text-[#FF5722]" />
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
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
          >
            <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        {cameraSupported && (
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-[var(--divider)]">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 rounded-xl border-2 border-[#FF5722]/85 pointer-events-none" />
          </div>
        )}

        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] flex items-center gap-2">
          {loadingLookup && <Loader2 size={13} className="animate-spin text-[#76ABAE]" />}
          <span>{statusMsg}</span>
        </p>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#FF5722]/12 border border-[#FF5722]/30 text-xs font-semibold text-[#FF5722]">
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
                if (e.key === "Enter" && manualCode.trim()) handleBarcodeLookup(manualCode.trim());
              }}
              className="flex-1 rounded-xl px-3.5 py-2 text-sm tabular-nums outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
            />
            <button
              type="button"
              disabled={loadingLookup || manualCode.replace(/\D/g, "").length < 6}
              onClick={() => handleBarcodeLookup(manualCode.trim())}
              className="px-4 py-2 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white disabled:opacity-40"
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
