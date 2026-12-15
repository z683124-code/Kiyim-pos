import ExcelJS from "exceljs";
import { sanitizeExcelCell } from "./excel-sanitize";

export const MAX_EXCEL_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EXCEL_ROWS = 5000;
export const MAX_ZIP_ENTRIES = 200;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ZIP_COMPRESSION_RATIO = 100;

const ALLOWED_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "application/octet-stream",
  "",
]);

export interface ExcelValidationResult {
  valid: boolean;
  error?: string;
  stats?: {
    fileSize: number;
    entryCount: number;
    totalUncompressedSize: number;
  };
}

/**
 * Validates an uploaded .xlsx file buffer BEFORE passing it to the ExcelJS parser.
 * Checks file size, extension, MIME type, ZIP magic bytes, and inspects the ZIP Central Directory
 * without decompressing any entries to protect against ZIP bombs, path traversal, and malformed archives.
 */
export function validateExcelUploadBuffer(
  buffer: Buffer,
  filename?: string,
  mimeType?: string
): ExcelValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "Yuklangan fayl bo‘sh." };
  }

  if (buffer.length > MAX_EXCEL_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: "Fayl hajmi ruxsat etilgan maksimal 10 MB chegarasidan oshib ketdi.",
    };
  }

  if (filename) {
    const lower = filename.toLowerCase().trim();
    if (!lower.endsWith(".xlsx")) {
      return {
        valid: false,
        error: "Faqat .xlsx formatidagi Excel fayllar qo‘llab-quvvatlanadi.",
      };
    }
  }

  if (mimeType) {
    const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      return {
        valid: false,
        error: "Noto‘g‘ri fayl turi (MIME). Faqat haqiqiy .xlsx fayl yuklang.",
      };
    }
  }

  // Check ZIP Local File Header magic bytes: PK\x03\x04
  if (
    buffer.length < 22 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return {
      valid: false,
      error: "Fayl haqiqiy .xlsx (ZIP) formatida emas yoki shikastlangan.",
    };
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end of buffer
  const maxCommentSearch = Math.min(buffer.length, 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= buffer.length - maxCommentSearch; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    return {
      valid: false,
      error: "Shubhali yoki buzilgan ZIP arxivi: markaziy katalog topilmadi.",
    };
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0 || totalEntries > MAX_ZIP_ENTRIES) {
    return {
      valid: false,
      error: `Shubhali arxiv: ichki fayllar soni ruxsat etilgan chegaradan tashqarida (${totalEntries}).`,
    };
  }

  if (cdOffset + cdSize > eocdOffset) {
    return {
      valid: false,
      error: "Shubhali ZIP arxivi: markaziy katalog chegaralari noto‘g‘ri.",
    };
  }

  let offset = cdOffset;
  let totalUncompressedSize = 0;
  let hasContentTypes = false;
  let hasXlDir = false;

  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > eocdOffset) {
      return { valid: false, error: "Buzilgan ZIP markaziy katalog yozuvi." };
    }

    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x02014b50) {
      return { valid: false, error: "Noto‘g‘ri ZIP markaziy katalog signaturasi." };
    }

    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLen = buffer.readUInt16LE(offset + 28);
    const extraFieldLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);

    if (offset + 46 + fileNameLen > eocdOffset) {
      return { valid: false, error: "Buzilgan ZIP fayl nomi uzunligi." };
    }

    const entryName = buffer.toString("utf8", offset + 46, offset + 46 + fileNameLen);

    // Reject path traversal or absolute paths inside ZIP
    if (
      entryName.includes("..") ||
      entryName.startsWith("/") ||
      entryName.startsWith("\\")
    ) {
      return {
        valid: false,
        error: "Xavfsizlik: arxiv ichida ruxsat etilmagan fayl yo‘li aniqlandi.",
      };
    }

    // Check ZIP64 sentinel values (0xFFFFFFFF) or extreme compression ratio (ZIP bomb check)
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      return {
        valid: false,
        error: "Juda katta yoki ZIP64 formatidagi shubhali arxivlar qabul qilinmaydi.",
      };
    }

    if (uncompressedSize > 1024 * 1024 && compressedSize > 0) {
      const ratio = uncompressedSize / compressedSize;
      if (ratio > MAX_ZIP_COMPRESSION_RATIO) {
        return {
          valid: false,
          error: "Xavfsizlik: ZIP bomb xavfi (haddan tashqari yuqori siqish nisbati) aniqlandi.",
        };
      }
    }

    totalUncompressedSize += uncompressedSize;
    if (totalUncompressedSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
      return {
        valid: false,
        error: "Xavfsizlik: arxivning siqilmagan hajmi ruxsat etilgan 50 MB chegarasidan oshdi.",
      };
    }

    if (entryName === "[Content_Types].xml") hasContentTypes = true;
    if (entryName.startsWith("xl/")) hasXlDir = true;

    offset += 46 + fileNameLen + extraFieldLen + commentLen;
  }

  if (!hasContentTypes || !hasXlDir) {
    return {
      valid: false,
      error: "Fayl yaroqli Excel (.xlsx) hujjati tuzilishiga ega emas.",
    };
  }

  return {
    valid: true,
    stats: {
      fileSize: buffer.length,
      entryCount: totalEntries,
      totalUncompressedSize,
    },
  };
}

/**
 * Safely extracts a primitive value from an ExcelJS cell without evaluating formulas.
 */
export function extractSafeCellValue(val: ExcelJS.CellValue): string | number | boolean {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return val;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || "").join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
    if ("result" in val && val.result !== undefined) {
      const res = val.result;
      if (typeof res === "string" || typeof res === "number" || typeof res === "boolean") {
        return res;
      }
      if (res instanceof Date) return res.toISOString();
      return "";
    }
    if ("error" in val) {
      return "";
    }
  }
  return "";
}

/**
 * Parses an ExcelJS worksheet's rows into an array of key-value records (similar to sheet_to_json),
 * enforcing the maximum row count limit.
 */
export function parseWorksheetToRows(
  worksheet: ExcelJS.Worksheet,
  maxRows: number = MAX_EXCEL_ROWS
): { rows: Record<string, string | number | boolean>[]; error?: string } {
  const headers: string[] = [];
  const rows: Record<string, string | number | boolean>[] = [];

  const headerRow = worksheet.getRow(1);
  if (!headerRow || headerRow.cellCount === 0) {
    return { rows: [] };
  }

  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(extractSafeCellValue(cell.value)).trim();
  });

  if (headers.filter(Boolean).length === 0) {
    return { rows: [] };
  }

  let dataRowCount = 0;
  for (let rowNum = 2; rowNum <= worksheet.rowCount; rowNum++) {
    const row = worksheet.getRow(rowNum);
    if (!row || !row.hasValues) continue;

    dataRowCount++;
    if (dataRowCount > maxRows) {
      return {
        rows: [],
        error: `Excel faylda qatorlar soni maksimal ${maxRows} ta chegaradan oshib ketdi.`,
      };
    }

    const record: Record<string, string | number | boolean> = {};
    let hasNonEmpty = false;

    for (let colIdx = 1; colIdx < headers.length; colIdx++) {
      const header = headers[colIdx];
      if (!header) continue;
      const cellVal = extractSafeCellValue(row.getCell(colIdx).value);
      if (cellVal !== "") hasNonEmpty = true;
      record[header] = cellVal;
    }

    if (hasNonEmpty) {
      rows.push(record);
    }
  }

  return { rows };
}

/**
 * Appends a worksheet to an ExcelJS Workbook from row objects.
 * Enforces Stage 9.4.1 Formula Injection sanitization and ensures all string cells
 * are written strictly as plain text primitives (never as ExcelJS formula objects).
 */
export function appendSanitizedSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  rows: Record<string, any>[]
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName);
  if (!rows || rows.length === 0) {
    return sheet;
  }

  const headers = Object.keys(rows[0]);
  sheet.columns = headers.map((header) => ({
    header,
    key: header,
    width: Math.max(header.length + 4, 14),
  }));

  // Style header row cleanly
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  for (const row of rows) {
    const sanitizedValues: Record<string, any> = {};
    for (const key of headers) {
      const val = sanitizeExcelCell(row[key]);
      // Ensure we never pass an object that ExcelJS could interpret as a formula or hyperlink
      if (val !== null && val !== undefined && typeof val === "object" && !(val instanceof Date)) {
        sanitizedValues[key] = sanitizeExcelCell(String(val));
      } else {
        sanitizedValues[key] = val;
      }
    }
    sheet.addRow(sanitizedValues);
  }

  return sheet;
}
