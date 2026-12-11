/**
 * fullXlsx.ts
 * یک پوشش کامل و سبک روی SheetJS برای خواندن همهٔ برگه‌های اکسل (چند شیت، xlsx/xls/csv)
 * و ساخت فایل xlsx با چند برگه و فرمول‌های واقعی اکسل.
 *
 * نکته: کتابخانهٔ SheetJS به صورت یک بستهٔ ES در vendor/xlsx.mjs وارد پروژه شده است
 * تا بدون وابستگی به CDN و در حالت آفلاین هم کار کند.
 */
// SheetJS به صورت ماژول ES در vendor قرار دارد؛ نوع‌های عمومی آن را خودمان تعریف می‌کنیم
// تا نیازی به بستهٔ اضافی types نباشد.
import * as XLSX from '../../vendor/xlsx.mjs';

interface XlsxCell {
  v?: unknown;
  f?: string;
  t?: string;
}

type XlsxSheet = Record<string, unknown> & { '!ref'?: string; '!cols'?: unknown[]; '!views'?: unknown[] };

interface XlsxWorkbook {
  SheetNames: string[];
  Sheets: Record<string, XlsxSheet>;
}

interface XlsxApi {
  read: (data: ArrayBuffer | string, opts?: Record<string, unknown>) => XlsxWorkbook;
  write: (wb: XlsxWorkbook, opts?: Record<string, unknown>) => ArrayBuffer | Uint8Array;
  utils: {
    decode_range: (ref: string) => { s: { r: number; c: number }; e: { r: number; c: number } };
    encode_cell: (cell: { r: number; c: number }) => string;
    book_new: () => XlsxWorkbook;
    aoa_to_sheet: (aoa: unknown[][]) => XlsxSheet;
    book_append_sheet: (wb: XlsxWorkbook, ws: XlsxSheet, name: string) => void;
  };
}

const XLSX_API = XLSX as unknown as XlsxApi;

export type SheetMatrix = string[][];

export interface SheetTable {
  /** نام برگه */
  name: string;
  /** سطرهای متنی (مقادیر همه به رشته تبدیل شده‌اند) */
  rows: SheetMatrix;
  /** شمارهٔ سطر سرستون (۰-مبنا) پس از تشخیص خودکار */
  headerRowIndex: number;
}

export interface WorkbookTable {
  fileName: string;
  sheets: SheetTable[];
}

const EXTENSION_RE = /\.(xlsx|xlsm|xlsb|xls|csv|tsv|txt|ods)$/i;

export function isSpreadsheetFile(file: File): boolean {
  return EXTENSION_RE.test(file.name.trim());
}

function cellToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? value.toFixed(0)
      : String(Math.round(value * 1e10) / 1e10);
  }
  return String(value).trim();
}

/** امتیاز یک سطر برای اینکه سرستون باشد (بزرگ‌تر = محتمل‌تر) */
function headerRowScore(values: string[]): number {
  const nonEmpty = values.map((v) => v.trim()).filter((v) => v !== '');
  if (nonEmpty.length === 0) return 0;

  // سطر عنوان معمولاً فقط یک یا دو سلول پر دارد و متنش بلند است
  if (nonEmpty.length <= 2 && nonEmpty.some((c) => c.length > 25)) return -5;

  const headerKeywords = [
    'نام',
    'نام خانوادگی',
    'کد ملی',
    'شماره حساب',
    'شبا',
    'حساب',
    'کد پرسنلی',
    'پرسنلی',
    'محل خدمت',
    'شغل',
    'سمت',
    'مبلغ',
    'حقوق',
    'توضیح',
    'ردیف',
    'تاریخ',
    'شماره',
    'کد',
    'بانک',
    'موبایل',
    'تلفن',
    'ملی',
    'جام جم',
    'جام‌جم',
    'واحد',
    'بخش',
    'وضعیت',
    'name',
    'national',
    'account',
    'salary',
    'amount',
    'city',
    'job',
    'bank',
    'mobile',
    'phone',
    'code',
    'id',
  ];

  let score = 0;
  for (const cell of nonEmpty) {
    const text = cell.toLowerCase();
    // سلول خیلی طولانی = عنوان/توضیح، نه سرستون
    if (text.length > 40) {
      score -= 3;
      continue;
    }
    // عدد خالص = سطر داده
    if (/^[\d\s.,:/-]+$/.test(text)) {
      score -= 2;
      continue;
    }
    // تاریخ فارسی/میلادی هم نشانهٔ داده است
    if (/^\d{2,4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(text)) {
      score -= 2;
      continue;
    }
    if (headerKeywords.some((k) => text.includes(k.toLowerCase()))) score += 3;
    else score += 1;
  }
  // سرستون واقعی معمولاً حداقل ۳ ستون دارد
  if (nonEmpty.length >= 3) score += 2;
  return score;
}

/** تشخیص بهترین سطر سرستون در ماتریس (با تحمل سطر عنوان بالای جدول) */
export function detectHeaderRow(rows: SheetMatrix): number {
  const scanLimit = Math.min(rows.length, 15);
  let bestIndex = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < scanLimit; i += 1) {
    const score = headerRowScore(rows[i] ?? []);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** تبدیل متن خام یک برگه به ماتریس رشته‌ای دوبعدی */
function sheetToMatrix(sheet: XlsxSheet): SheetMatrix {
  if (!sheet || !sheet['!ref']) return [];
  const range = XLSX_API.utils.decode_range(sheet['!ref'] as string);
  // اگر شیت مرجبی/سلول‌های پرت داشته باشد، محدوده را واقع‌بینانه نگه می‌داریم
  const maxRows = Math.min(range.e.r + 1, 200000);
  const maxCols = Math.min(range.e.c + 1, 120);
  const matrix: SheetMatrix = [];
  for (let r = range.s.r; r < maxRows; r += 1) {
    const row: string[] = [];
    let hasValue = false;
    for (let c = range.s.c; c < maxCols; c += 1) {
      const addr = XLSX_API.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XlsxCell | undefined;
      const text = cellToText(cell?.v);
      if (text !== '') hasValue = true;
      row.push(text);
    }
    if (hasValue) matrix.push(row);
  }
  return matrix;
}

/** خواندن همهٔ برگه‌های یک فایل اکسل (xlsx/xls/csv) */
export async function readSpreadsheetWorkbook(
  file: File
): Promise<{
  workbook: WorkbookTable;
  error?: string;
}> {
  try {
    const buffer = await file.arrayBuffer();
    const isUtf8Text = /\.(csv|tsv|txt)$/i.test(file.name);
    const readed = XLSX_API.read(isUtf8Text ? new TextDecoder('utf-8').decode(new Uint8Array(buffer)) : buffer, {
      type: isUtf8Text ? 'string' : 'array',
      cellDates: true,
      dense: false,
      raw: false,
    });
    const sheets: SheetTable[] = readed.SheetNames.map((name: string) => {
      const ws = readed.Sheets[name];
      const rows = sheetToMatrix(ws);
      return { name, rows, headerRowIndex: detectHeaderRow(rows) };
    }).filter((s: SheetTable) => s.rows.length > 0);
    if (sheets.length === 0) {
      return {
        workbook: { fileName: file.name, sheets: [] },
        error: 'هیچ داده‌ای در فایل پیدا نشد. آیا فایل خالی است؟',
      };
    }
    return { workbook: { fileName: file.name, sheets } };
  } catch (err) {
    return {
      workbook: { fileName: file.name, sheets: [] },
      error:
        err instanceof Error && err.message
          ? `خطا در خواندن فایل: ${err.message}`
          : 'خطا در خواندن فایل اکسل. فرمت فایل را بررسی کنید.',
    };
  }
}

export type OutSheetCell =
  | string
  | number
  | null
  | { f: string; t?: 'n' | 's' };

export interface OutSheet {
  name: string;
  /** سطرهای خروجی؛ سلول‌های عددی و متنی */
  rows: OutSheetCell[][];
  /** عرض ستون‌های دلخواه (به کاراکتر) */
  colWidths?: number[];
  /** جهت برگه */
  rtl?: boolean;
  /** ردیف سرستون (۱-مبنا) برای قفل کردن/استایل؛ اختیاری */
  headerRow?: number;
}

/**
 * ساخت فایل xlsx واقعی با چند برگه، سلول‌های عددی و فرمول‌های اکسل
 */
export function buildWorkbookXlsx(sheets: OutSheet[]): Uint8Array {
  const wb = XLSX_API.utils.book_new();
  for (const sheet of sheets) {
    const aoa = sheet.rows.map((row) =>
      row.map((cell) => {
        if (cell === null) return '';
        if (typeof cell === 'object') return { f: cell.f, t: cell.t ?? 'n' };
        return cell;
      })
    );
    const ws = XLSX_API.utils.aoa_to_sheet(aoa);
    if (sheet.colWidths && sheet.colWidths.length > 0) {
      ws['!cols'] = sheet.colWidths.map((w) => ({ wch: w }));
    }
    if (sheet.rtl !== false) ws['!views'] = [{ RTL: true }];
    XLSX_API.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name));
  }
  const out = XLSX_API.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function sanitizeSheetName(raw: string): string {
  const cleaned = (raw ?? '').replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31);
  return cleaned || 'Sheet1';
}

/** دانلود بایت‌ها به‌عنوان فایل */
export function downloadBytes(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, fileName);
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
