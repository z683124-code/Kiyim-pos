"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, X, RefreshCw, AlertCircle, CheckCircle2, Zap } from "lucide-react";
import { parseScannerInput, playAudioFeedback } from "@/lib/barcode";

interface CameraQRScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (barcode: string) => void;
}

export default function CameraQRScanner({
  isOpen,
  onClose,
  onScanSuccess,
}: CameraQRScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanned, setLastScanned] = useState<string>("");
  const [manualCode, setManualCode] = useState<string>("");

  // Start Camera Stream
  const startCamera = async () => {
    setErrorMessage("");
    setHasPermission(null);
    setIsScanning(true);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Ushbu brauzerda kamera funksiyasi qo‘llab-quvvatlanmaydi (HTTPS yoki localhost talab qilinadi)");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setHasPermission(true);

      // Start detection loop
      startDetectionLoop();
    } catch (err: any) {
      console.warn("Camera start warning:", err);
      setHasPermission(false);
      setIsScanning(false);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setErrorMessage("Kameradan foydalanishga brauzer ruxsati berilmadi. Iltimos, manzil qatorida kamera ruxsatini yoqing.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setErrorMessage("Qurilmada kamera topilmadi. USB skaner yoki qo‘lda kiritishdan foydalaning.");
      } else {
        setErrorMessage(err.message || "Kamerani ishga tushirib bo‘lmadi");
      }
    }
  };

  // Stop Camera Stream
  const stopCamera = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
  };

  // Barcode / QR Detection Loop using BarcodeDetector API
  const startDetectionLoop = () => {
    const BarcodeDetectorAPI = (window as any).BarcodeDetector;
    let detector: any = null;

    if (BarcodeDetectorAPI) {
      try {
        detector = new BarcodeDetectorAPI({
          formats: ["qr_code", "ean_13", "code_128", "code_39", "upc_a", "upc_e"],
        });
      } catch (e) {
        detector = new BarcodeDetectorAPI();
      }
    }

    let isCooldown = false;

    const tick = async () => {
      if (!videoRef.current || !streamRef.current) return;

      if (detector && videoRef.current.readyState === videoRef.current.HAVE_ENOUGH_DATA && !isCooldown) {
        try {
          const barcodes = await detector.detect(videoRef.current);
          if (barcodes && barcodes.length > 0) {
            const rawValue = barcodes[0].rawValue;
            const cleanCode = parseScannerInput(rawValue);

            if (cleanCode && cleanCode !== lastScanned) {
              isCooldown = true;
              setLastScanned(cleanCode);
              playAudioFeedback("success");
              onScanSuccess(cleanCode);

              // Pause 1 second before next auto-scan to prevent spamming
              setTimeout(() => {
                isCooldown = false;
              }, 1200);
            }
          }
        } catch (detectErr) {
          // Frame detection transient error
        }
      }

      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (isOpen) {
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = parseScannerInput(manualCode);
    if (!clean) return;
    playAudioFeedback("success");
    onScanSuccess(clean);
    setManualCode("");
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Kamera Orqali QR / Skaner</h3>
              <p className="text-[11px] text-slate-400">QR kod yoki shtrix-kodni kameraga qarating</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder Window */}
        <div className="relative aspect-square max-h-[340px] bg-black flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              hasPermission ? "opacity-100" : "opacity-0"
            }`}
          />

          {/* Active Viewfinder Overlays */}
          {hasPermission && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              {/* Darkened mask with center cutout */}
              <div className="relative w-56 h-56 rounded-2xl border-2 border-emerald-400 shadow-2xl flex items-center justify-center">
                {/* Corner markers */}
                <span className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg" />
                <span className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg" />
                <span className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg" />
                <span className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-emerald-400 rounded-br-lg" />

                {/* Animated Laser Scan Line */}
                <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_8px_#34d399] animate-pulse" />
              </div>
            </div>
          )}

          {/* Permission / Error States */}
          {hasPermission === false && (
            <div className="p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-white">Kameraga ulanib bo‘lmadi</h4>
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs mx-auto">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={startCamera}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700 transition flex items-center gap-2 mx-auto cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Qayta urinish
              </button>
            </div>
          )}

          {/* Success Banner */}
          {lastScanned && (
            <div className="absolute bottom-3 left-3 right-3 p-2 bg-emerald-600/95 backdrop-blur-md text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-lg animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span className="truncate">Skan qilindi: {lastScanned}</span>
            </div>
          )}
        </div>

        {/* Manual Input Fallback */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3">
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Shtrix-kodni qo‘lda kiritish..."
              className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow"
            >
              Qo‘shish
            </button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>USB Skaner ham faol ishlaydi</span>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white underline cursor-pointer"
            >
              Yopish
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
