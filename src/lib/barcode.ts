/**
 * KIYIM POS — Professional Barcode & QR Utilities
 * Code-128 & EAN-13 encoding, SVG generation, check-digits, and QR security parser
 */

// 1. EAN-13 Check Digit Calculation
export function calculateEAN13CheckDigit(twelveDigits: string): number {
  if (twelveDigits.length !== 12 || !/^\d+$/.test(twelveDigits)) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(twelveDigits[i], 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

// 2. Generate a valid Uzbekistan EAN-13 Barcode (Prefix: 478)
export function generateEAN13Barcode(prefix = "478"): string {
  // 478 + 3 digits category/store + 6 random digits = 12 digits
  const randomBody = Math.floor(100000000 + Math.random() * 900000000).toString().padStart(9, "0");
  const twelveDigits = (prefix + randomBody).slice(0, 12);
  const checkDigit = calculateEAN13CheckDigit(twelveDigits);
  return twelveDigits + checkDigit.toString();
}

// 3. Validate EAN-13
export function isValidEAN13(code: string): boolean {
  if (!code || code.length !== 13 || !/^\d+$/.test(code)) return false;
  const twelve = code.slice(0, 12);
  const expectedCheck = calculateEAN13CheckDigit(twelve);
  return parseInt(code[12], 10) === expectedCheck;
}

// 4. Code 128 Encoding Table (Standard Code 128 Type B)
// Each character is encoded by 6 bar/space widths (sum of widths = 11 modules)
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "233111" // 106 = Stop
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Encodes an ASCII string into Code 128 bar/space sequence (1s and 0s)
 */
export function encodeCode128B(text: string): string {
  if (!text) return "";
  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    // ASCII 32 to 126 maps to Code 128 values 0 to 94
    const val = charCode >= 32 && charCode <= 126 ? charCode - 32 : 0;
    codes.push(val);
    checksum += val * (i + 1);
  }

  const checkDigit = checksum % 103;
  codes.push(checkDigit);
  codes.push(STOP_CODE);

  // Convert widths to binary string of 1s (bars) and 0s (spaces)
  let binary = "";
  for (let idx = 0; idx < codes.length; idx++) {
    const pattern = CODE128_PATTERNS[codes[idx]];
    if (!pattern) continue;
    let isBar = true;
    for (let p = 0; p < pattern.length; p++) {
      const width = parseInt(pattern[p], 10);
      binary += (isBar ? "1" : "0").repeat(width);
      isBar = !isBar;
    }
  }
  // Stop symbol has an extra terminating bar of width 2
  binary += "11";
  return binary;
}

/**
 * Generates an SVG path string or SVG elements for Code 128 barcode
 */
export function generateBarcodeSVG(text: string, options: { width?: number; height?: number; quietZone?: boolean } = {}): {
  svg: string;
  binary: string;
  totalModules: number;
} {
  const binary = encodeCode128B(text);
  const totalModules = binary.length;
  const height = options.height || 60;
  const quietZone = options.quietZone !== false ? 10 : 0;
  const fullWidth = totalModules + quietZone * 2;

  let pathD = "";
  let inBar = false;
  let barStart = 0;

  for (let i = 0; i < binary.length; i++) {
    if (binary[i] === "1" && !inBar) {
      inBar = true;
      barStart = i + quietZone;
    } else if (binary[i] === "0" && inBar) {
      inBar = false;
      const barWidth = i + quietZone - barStart;
      pathD += `M${barStart},0 h${barWidth} v${height} h-${barWidth} Z `;
    }
  }
  if (inBar) {
    const barWidth = binary.length + quietZone - barStart;
    pathD += `M${barStart},0 h${barWidth} v${height} h-${barWidth} Z `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fullWidth} ${height}" preserveAspectRatio="none" style="width: 100%; height: 100%;">
    <rect width="${fullWidth}" height="${height}" fill="#ffffff"/>
    <path d="${pathD}" fill="#000000"/>
  </svg>`;

  return { svg, binary, totalModules: fullWidth };
}

// 5. Secure QR / Scanner String Parser
// Extracts strictly the product barcode/sku from pure text, URL or JSON without trusting any client price or discount!
export function parseScannerInput(raw: string): string {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();

  // Case A: JSON object inside QR (e.g. {"barcode": "478000546862", "price": 100})
  // SECURITY RULE: Never trust price, stock, or discount from QR! Only take identifier.
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.barcode && typeof parsed.barcode === "string") {
        return parsed.barcode.trim();
      }
      if (parsed.sku && typeof parsed.sku === "string") {
        return parsed.sku.trim();
      }
      if (parsed.id && typeof parsed.id === "string") {
        return parsed.id.trim();
      }
    } catch {}
  }

  // Case B: URL inside QR (e.g. https://kiyimpos.uz/item?code=478000546862 or /p/478000546862)
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/")) {
    try {
      const url = new URL(trimmed, "http://kiyimpos.internal");
      const codeParam = url.searchParams.get("code") || url.searchParams.get("barcode") || url.searchParams.get("sku");
      if (codeParam) return codeParam.trim();
      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length > 0) {
        return segments[segments.length - 1].trim();
      }
    } catch {}
  }

  // Case C: Standard clean barcode or SKU string (e.g. "478000546862" or "TSH-PREM-BLK-L")
  return trimmed.replace(/[\r\n\t]/g, "").trim();
}

// 6. Audio Feedback using Web Audio API (No external sound files required)
let audioCtx: AudioContext | null = null;

export function playAudioFeedback(type: "success" | "error" | "limit"): void {
  if (typeof window === "undefined") return;

  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioCtx || audioCtx.state === "suspended") {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === "success") {
      // Crisp POS chime: 1200Hz -> 1800Hz
      osc.type = "sine";
      osc.frequency.setValueAtTime(1200, now);
      osc.frequency.exponentialRampToValueAtTime(1800, now + 0.08);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "limit") {
      // Warning double beep: 600Hz
      osc.type = "triangle";
      osc.frequency.setValueAtTime(600, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      // Error low buzz: 220Hz saw
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(180, now + 0.2);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch (err) {
    // Audio context may be blocked before first user gesture
    console.warn("Audio feedback notice:", err);
  }
}
