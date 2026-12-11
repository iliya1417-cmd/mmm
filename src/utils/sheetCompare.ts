/**
 * sheetCompare.ts
 * موتور مقایسهٔ دو جدول اکسل + موتور شرط‌های قابل نوشتن توسط کاربر
 * (شبیه «فیلتر پیشرفته» اکسل و توابع COUNTIF/SUMIF)
 *
 * تمام منطق بدون اعتماد به فرمول‌های اکسل نوشته شده تا پیش‌بینی‌پذیر باشد،
 * اما خروجی اکسل با فرمول‌های واقعی تولید می‌شود.
 */
import { toEnglishDigits } from './payroll';

// ---------------------------------------------------------------------------
// ابزارهای نرمال‌سازی
// ---------------------------------------------------------------------------

export function normalizeText(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return toEnglishDigits(String(raw))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ') // نیم‌فاصله
    .replace(/[آأإا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ی')
    .replace(/[\u064B-\u065F\u0670]/g, '') // اعراب
    .replace(/[_\-./]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** نرمال‌سازی سخت‌گیرانه برای مقایسهٔ نام (حذف فاصله‌های اضافه، یکسان‌سازی ی/ک) */
export function nameKey(raw: string | number | null | undefined): string {
  return normalizeText(raw).replace(/[\s.\-_]/g, '');
}

/** نرمال‌سازی شماره حساب/شبا/کد ملی */
export function accountKey(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const eng = toEnglishDigits(String(raw)).toUpperCase();
  const cleaned = eng.replace(/[\s\-_.]/g, '');
  // اگر شبا IR است، همان طور مقایسه می‌شود
  return cleaned;
}

/** فقط ارقام — برای کد ملی و شماره حساب بانکی خالص */
export function digitsKey(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return toEnglishDigits(String(raw)).replace(/\D/g, '');
}

/** تبدیل یک رشتهٔ متنبه‌عدد (با احتساب ارقام فارسی و جداکننده‌ها) */
export function parseAmount(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const eng = toEnglishDigits(String(raw))
    .replace(/[^\d.\-]/g, '');
  if (!eng || eng === '-' || eng === '.') return 0;
  const n = Number(eng);
  return Number.isFinite(n) ? n : 0;
}

/** نام بانک را با توجه به پیشوند شبا حدس می‌زند (کد بانک در شبا) */
const IBAN_BANK_CODES: Record<string, string> = {
  '017': 'بانک ملی ایران',
  '012': 'بانک ملت',
  '019': 'بانک صادرات',
  '018': 'بانک تجارت',
  '015': 'بانک سپه',
  '013': 'بانک رفاه کارگران',
  '016': 'بانک کشاورزی',
  '014': 'بانک مسکن',
  '021': 'پست بانک ایران',
  '022': 'بانک توسعه تعاون',
  '034': 'بانک سامان',
  '057': 'بانک پاسارگاد',
  '054': 'بانک پارسیان',
  '058': 'بانک سرمایه',
  '061': 'بانک شهر',
  '062': 'بانک تات',
  '063': 'بانک انصار',
  '069': 'بانک دی',
  '059': 'بانک سینا',
  '052': 'بانک قوامین',
  '053': 'بانک کارآفرین',
  '055': 'بانک اقتصاد نوین',
  '056': 'بانک صنعت و معدن',
  '060': 'بانک مهر اقتصاد',
  '066': 'بانک آینده',
  '065': 'بانک حکمت ایرانیان',
  '070': 'بانک نور',
  '078': 'بانک خاورمیانه',
  '095': 'بانک ایران زمین',
};

export function detectBankFromAccount(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = accountKey(raw).replace(/\s/g, '');
  const m = cleaned.match(/^IR(\d{2})(\d{3})/);
  if (!m) return null;
  return IBAN_BANK_CODES[m[2]] ?? null;
}

// ---------------------------------------------------------------------------
// نقشه‌برداری سرستون‌ها به فیلدهای استاندارد
// ---------------------------------------------------------------------------

export type FieldId =
  | 'rowNumber'
  | 'personnelCode'
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'nationalId'
  | 'jobTitle'
  | 'jobType'
  | 'department'
  | 'workLocation'
  | 'bankName'
  | 'accountNational'
  | 'accountJamjam'
  | 'bankAccount'
  | 'mobile'
  | 'workPhone'
  | 'hireDate'
  | 'status'
  | 'amount'
  | 'description'
  | 'unknown';

export const FIELD_LABELS: Record<FieldId, string> = {
  rowNumber: 'ردیف',
  personnelCode: 'کد پرسنلی',
  fullName: 'نام و نام خانوادگی',
  firstName: 'نام',
  lastName: 'نام خانوادگی',
  nationalId: 'کد ملی',
  jobTitle: 'عنوان شغلی (سمت)',
  jobType: 'نوع شغل',
  department: 'واحد / بخش',
  workLocation: 'محل خدمت',
  bankName: 'نام بانک',
  accountNational: 'شماره حساب ملی',
  accountJamjam: 'شماره حساب جام‌جم',
  bankAccount: 'شماره حساب / شبا',
  mobile: 'تلفن همراه',
  workPhone: 'تلفن محل خدمت',
  hireDate: 'تاریخ استخدام',
  status: 'وضعیت',
  amount: 'مبلغ',
  description: 'توضیحات',
  unknown: 'ستون ناشناخته',
};

// نکته: normalizeText جداکننده‌های _ - . / را به فاصله تبدیل می‌کند،
// بنابراین الگوهای انگلیسی زیر با \s ساده کار می‌کنند.

const HEADER_PATTERNS: ReadonlyArray<{ field: FieldId; patterns: RegExp[] }> = [
  {
    field: 'personnelCode',
    patterns: [
      /کد\s*پرسنل/,
      /شماره\s*پرسنل/,
      /^کد$/,
      /^(personnel|employee|staff)\s*(code|id|no)/,
      /^(code|id|no)$/,
    ],
  },
  {
    field: 'accountJamjam',
    patterns: [/جام\s*جم/, /جامجم/, /jam\s*-?\s*jam/],
  },
  {
    field: 'accountNational',
    patterns: [
      /حساب\s*ملی/,
      /ملی\s*حساب/,
      /حساب\s*ملّی/,
      /national\s*(account|acc)/,
      /account\s*national/,
    ],
  },
  {
    field: 'nationalId',
    patterns: [
      /کد\s*ملی/,
      /شماره\s*ملی/,
      /^ملی$/,
      /national\s*(id|code|no)/,
      /^(nid|melli|meli)$/,
    ],
  },
  {
    field: 'bankAccount',
    patterns: [
      /^(شماره\s*)?حساب$/,
      /شماره\s*حساب\s*بانک/,
      /حساب\s*بانکی/,
      /^شبا$/,
      /شماره\s*شبا/,
      /حساب\s*-?\s*۱$/,
      /حساب\s*-?\s*1$/,
      /حساب\s*اول/,
      /^(bank\s*)?(acc|account)(\s*(no|number|#))?$/,
      /^(iban|sheba|shaba)$/,
      /card\s*(no|number)/,
    ],
  },
  {
    field: 'fullName',
    patterns: [
      /^(نام\s*و\s*نام\s*خانوادگی|نام\s*و\s*فامیل|نام\s*کامل)$/,
      /^(full\s*name|name\s*and\s*(surname|family))$/,
      /^name$/,
    ],
  },
  {
    field: 'firstName',
    patterns: [/^نام$/, /نام\s*کوچک/, /^(first\s*name|given\s*name|forename)$/],
  },
  {
    field: 'lastName',
    patterns: [
      /^نام\s*خانوادگی$/,
      /^فامیل$/,
      /نام\s*بزرگ/,
      /^(last\s*name|surname|family\s*name|family)$/,
    ],
  },
  {
    field: 'jobType',
    patterns: [
      /نوع\s*شغل/,
      /نوع\s*استخدام/,
      /نوع\s*قرارداد/,
      /^(job\s*type|employment\s*(type|status)|contract\s*type)/,
    ],
  },
  {
    field: 'jobTitle',
    patterns: [
      /عنوان\s*شغل/,
      /^سمت$/,
      /^شغل$/,
      /^پست$/,
      /عنوان\s*پست/,
      /^(job\s*title|title|position|post|role)$/,
    ],
  },
  {
    field: 'department',
    patterns: [
      /واحد/,
      /بخش/,
      /دپارتمان/,
      /معاونت/,
      /گروه/,
      /^(department|dept|unit|section|division|group)$/,
    ],
  },
  {
    field: 'workLocation',
    patterns: [
      /محل\s*خدمت/,
      /محل\s*کار/,
      /محل\s*اشتغال/,
      /^خدمت$/,
      /^(work\s*location|workplace|work\s*place|location|site|city|office)$/,
    ],
  },
  {
    field: 'bankName',
    patterns: [/^بانک$/, /نام\s*بانک/, /^bank$/],
  },
  {
    field: 'mobile',
    patterns: [/همراه/, /موبایل/, /تلفن\s*همراه/, /^(mobile|cell(phone)?)$/],
  },
  {
    field: 'workPhone',
    patterns: [
      /تلفن\s*محل/,
      /تلفن\s*کار/,
      /تلفن\s*ثابت/,
      /^تلفن$/,
      /^(phone|tel|telephone|work\s*phone)$/,
    ],
  },
  {
    field: 'hireDate',
    patterns: [/تاریخ\s*(استخدام|ورود|شروع)/, /^تاریخ$/, /^(hire\s*date|start\s*date|date)$/],
  },
  {
    field: 'status',
    patterns: [/وضعیت/, /فعال|غیرفعال/, /^(status|state|active)$/],
  },
  {
    field: 'amount',
    patterns: [
      /مبلغ/,
      /^حقوق$/,
      /حقوق\s*(ماهانه|پایه|ثابت|دستمزد)/,
      /^دستمزد$/,
      /^پرداختی$/,
      /^مانده$/,
      /^جمع$/,
      /مبلغ\s*ریال/,
      /^(amount|salary|pay|payment|wage|net|total|sum|price|value)$/,
    ],
  },
  {
    field: 'description',
    patterns: [
      /توضیح/,
      /شرح/,
      /^نوع\s*پرداخت$/,
      /علت/,
      /دلیل/,
      /پیوست/,
      /^(description|desc|note|notes|comment|remark|reason)$/,
    ],
  },
  {
    field: 'rowNumber',
    patterns: [/^ردیف$/, /^شماره\s*ردیف$/, /^#$/, /^(row|no\.?|index|seq(uence)?)$/],
  },
];

/** تشخیص فیلد استاندارد برای یک سرستون */
export function fieldForHeader(raw: string): FieldId {
  const text = normalizeText(raw);
  if (!text) return 'unknown';
  for (const { field, patterns } of HEADER_PATTERNS) {
    if (patterns.some((re) => re.test(text))) return field;
  }
  return 'unknown';
}

export interface ColumnMapping {
  index: number;
  header: string;
  field: FieldId;
}

export interface ParsedSheet {
  columns: ColumnMapping[];
  /** سطرهای داده بعد از سرستون؛ هر سطر آرایه‌ای به اندازهٔ ستون‌ها */
  rows: string[][];
  headerRowIndex: number;
  /** نام شیت مبدأ */
  sheetName: string;
}

/** ساخت نگاشت ستون‌ها از یک ماتریس خام و سطر سرستون */
export function mapColumns(
  header: string[],
  dataWidth: number,
  sheetName: string,
  headerRowIndex: number
): ParsedSheet {
  const width = Math.max(header.length, dataWidth);
  const columns: ColumnMapping[] = [];
  for (let i = 0; i < width; i += 1) {
    const raw = header[i]?.trim() ?? '';
    columns.push({
      index: i,
      header: raw || `ستون ${i + 1}`,
      field: fieldForHeader(raw),
    });
  }
  // اگر دو ستون «نام» و «نام خانوادگی» جدا هستند، fullName را ترکیب می‌کنیم
  return { columns, rows: [], headerRowIndex, sheetName };
}

export interface RecordRow {
  /** شمارهٔ سطر اصلی در فایل (۱-مبنا، شامل سرستون) */
  sourceRow: number;
  values: Record<FieldId, string>;
  /** همهٔ سلول‌های خام به ترتیب ستون */
  raw: string[];
}

export function buildRecords(sheet: ParsedSheet, rows: string[][]): RecordRow[] {
  const firstIdx = sheet.columns.find((c) => c.field === 'firstName');
  const lastIdx = sheet.columns.find((c) => c.field === 'lastName');
  return rows.map((cells, i) => {
    const values: Record<FieldId, string> = {
      rowNumber: '',
      personnelCode: '',
      fullName: '',
      firstName: '',
      lastName: '',
      nationalId: '',
      jobTitle: '',
      jobType: '',
      department: '',
      workLocation: '',
      bankName: '',
      accountNational: '',
      accountJamjam: '',
      bankAccount: '',
      mobile: '',
      workPhone: '',
      hireDate: '',
      status: '',
      amount: '',
      description: '',
      unknown: '',
    };
    for (const col of sheet.columns) {
      const val = cells[col.index] ?? '';
      if (!val) continue;
      if (col.field === 'unknown') {
        values.unknown = values.unknown ? `${values.unknown} | ${val}` : val;
        continue;
      }
      // اگر ستون تکراری از یک فیلد باشد، فقط اولین مقدار غیرخالی می‌ماند
      if (!values[col.field]) values[col.field] = val;
    }
    // اگر ستون «شماره حساب» وجود نداشت ولی حساب ملی/جام‌جم پر بود،
    // برای شرط‌ها و نمایش، همان را به‌عنوان حساب اصلی در نظر می‌گیریم.
    if (!values.bankAccount) {
      values.bankAccount = values.accountNational || values.accountJamjam || '';
    }

    // ترکیب نام و نام خانوادگی اگر ستون «نام کامل» وجود ندارد
    const firstCell = firstIdx ? (cells[firstIdx.index] ?? '') : '';
    const lastCell = lastIdx ? (cells[lastIdx.index] ?? '') : '';
    if (!values.fullName && (firstCell.trim() || lastCell.trim())) {
      values.fullName = [values.firstName || firstCell, values.lastName || lastCell]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(' ');
    }
    return {
      sourceRow: sheet.headerRowIndex + 2 + i,
      values,
      raw: cells,
    };
  });
}

// ---------------------------------------------------------------------------
// موتور شرط
// ---------------------------------------------------------------------------

export type ConditionOperator =
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'greaterThan'
  | 'greaterOrEqual'
  | 'lessThan'
  | 'lessOrEqual'
  | 'between'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'isDuplicate'
  | 'isUnique'
  | 'inList'
  | 'notInList';

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: 'مساوی است با',
  notEquals: 'مساوی نیست با',
  contains: 'شامل می‌شود',
  notContains: 'شامل نمی‌شود',
  startsWith: 'شروع می‌شود با',
  endsWith: 'ختم می‌شود با',
  greaterThan: 'بزرگ‌تر از',
  greaterOrEqual: 'بزرگ‌تر یا مساوی',
  lessThan: 'کوچک‌تر از',
  lessOrEqual: 'کوچک‌تر یا مساوی',
  between: 'بین (بازه)',
  isEmpty: 'خالی است',
  isNotEmpty: 'خالی نیست',
  isDuplicate: 'تکراری است',
  isUnique: 'منحصربه‌فرد است',
  inList: 'یکی از مقادیر فهرست',
  notInList: 'هیچ‌کدام از مقادیر فهرست نیست',
};

export const TEXT_OPERATORS: ConditionOperator[] = [
  'equals',
  'notEquals',
  'contains',
  'notContains',
  'startsWith',
  'endsWith',
  'isEmpty',
  'isNotEmpty',
  'isDuplicate',
  'isUnique',
  'inList',
  'notInList',
];

export const NUMBER_OPERATORS: ConditionOperator[] = [
  'equals',
  'notEquals',
  'greaterThan',
  'greaterOrEqual',
  'lessThan',
  'lessOrEqual',
  'between',
  'isEmpty',
  'isNotEmpty',
];

export interface Condition {
  id: string;
  field: FieldId | 'any';
  operator: ConditionOperator;
  value: string;
  value2: string;
  caseSensitive?: boolean;
}

export interface ConditionGroup {
  logic: 'and' | 'or';
  conditions: Condition[];
}

export interface ConditionContext {
  /** کلیدهای تکراری محاسبه‌شده برای فیلد جاری */
  duplicateKeysByField?: Partial<Record<FieldId, Set<string>>>;
}

function fieldCompareValue(field: FieldId | 'any', row: RecordRow): string {
  if (field === 'any') {
    return Object.entries(row.values)
      .filter(([k]) => k !== 'rowNumber' && k !== 'unknown')
      .map(([, v]) => v)
      .join(' ');
  }
  // برای «شماره حساب»، اگر فیلد اصلی خالی بود اما یکی از حساب‌های ملی/جام‌جم پر بود،
  // آن را به‌عنوان مقدار حساب در نظر می‌گیریم تا شرط «خالی» درست کار کند.
  if (field === 'bankAccount') {
    return (
      row.values.bankAccount ||
      row.values.accountNational ||
      row.values.accountJamjam ||
      ''
    );
  }
  return row.values[field] ?? '';
}

function matchesOne(cond: Condition, row: RecordRow, ctx?: ConditionContext): boolean {
  const rawVal = fieldCompareValue(cond.field, row);
  const op = cond.operator;

  if (op === 'isEmpty') return rawVal.trim() === '';
  if (op === 'isNotEmpty') return rawVal.trim() !== '';

  if (op === 'isDuplicate' || op === 'isUnique') {
    const field = cond.field;
    if (!field || field === 'any') {
      // خالی‌بودن: هیچ فیلدی تکراری نیست
      return op === 'isUnique';
    }
    const dupSet = ctx?.duplicateKeysByField?.[field];
    if (!dupSet) return op === 'isUnique';
    const key =
      field === 'nationalId'
        ? digitsKey(rawVal)
        : field === 'bankAccount' || field === 'accountNational' || field === 'accountJamjam'
          ? accountKey(rawVal)
          : field === 'fullName' || field === 'firstName' || field === 'lastName'
            ? nameKey(rawVal)
            : normalizeText(rawVal);
    if (key === '') return false;
    const isDup = dupSet.has(key);
    return op === 'isDuplicate' ? isDup : !isDup;
  }

  // عملیات متنی
  const a = cond.caseSensitive ? rawVal.trim() : normalizeText(rawVal);
  const b = cond.caseSensitive ? cond.value.trim() : normalizeText(cond.value);
  const b2 = cond.caseSensitive ? cond.value2.trim() : normalizeText(cond.value2);

  if (op === 'inList' || op === 'notInList') {
    const items = (cond.value || '')
      .split(/[,\n،]/)
      .map((s) => (cond.caseSensitive ? s.trim() : normalizeText(s)))
      .filter((s) => s !== '');
    if (items.length === 0) return false;
    const inList = items.some((item) => (cond.caseSensitive ? rawVal.trim() === item : a === item));
    return op === 'inList' ? inList : !inList;
  }

  // مقایسه عددی
  const numericOps: ConditionOperator[] = [
    'greaterThan',
    'greaterOrEqual',
    'lessThan',
    'lessOrEqual',
    'between',
  ];
  if (numericOps.includes(op)) {
    const num = parseAmount(rawVal);
    const v1 = parseAmount(cond.value);
    const v2 = parseAmount(cond.value2);
    switch (op) {
      case 'greaterThan':
        return num > v1;
      case 'greaterOrEqual':
        return num >= v1;
      case 'lessThan':
        return num < v1;
      case 'lessOrEqual':
        return num <= v1;
      case 'between': {
        const lo = Math.min(v1, v2);
        const hi = Math.max(v1, v2);
        return num >= lo && num <= hi;
      }
      default:
        return false;
    }
  }

  switch (op) {
    case 'equals':
      return a === b;
    case 'notEquals':
      return a !== b;
    case 'contains':
      return b !== '' && a.includes(b);
    case 'notContains':
      return b === '' || !a.includes(b);
    case 'startsWith':
      return b !== '' && a.startsWith(b);
    case 'endsWith':
      return b !== '' && a.endsWith(b);
    case 'between':
      return a >= b && a <= b2;
    default:
      return false;
  }
}

export function evaluateConditionGroup(
  group: ConditionGroup,
  row: RecordRow,
  ctx?: ConditionContext
): boolean {
  if (!group.conditions || group.conditions.length === 0) return true;
  const active = group.conditions.filter(
    (c) =>
      c.field !== undefined &&
      (c.operator === 'isEmpty' ||
        c.operator === 'isNotEmpty' ||
        c.operator === 'isDuplicate' ||
        c.operator === 'isUnique' ||
        c.value.trim() !== '' ||
        c.operator === 'inList' ||
        c.operator === 'notInList')
  );
  if (active.length === 0) return true;
  if (group.logic === 'and') {
    return active.every((c) => matchesOne(c, row, ctx));
  }
  return active.some((c) => matchesOne(c, row, ctx));
}

// ---------------------------------------------------------------------------
// تحلیل تکراری‌ها
// ---------------------------------------------------------------------------

export interface DuplicateGroup {
  key: string;
  displayValue: string;
  /** ایندکس ردیف‌های تکراری در آرایهٔ رکوردهای یک طرف */
  rowIndexes: number[];
  count: number;
}

export function findDuplicates(
  rows: RecordRow[],
  field: FieldId,
  ignoreEmpty = true
): DuplicateGroup[] {
  // برای «شماره حساب»، هر سه نوع حساب (اصلی، ملی، جام‌جم) بررسی می‌شوند
  if (field === 'bankAccount') {
    const buckets = new Map<string, { idxs: number[]; display: string }>();
    rows.forEach((row, i) => {
      for (const key of accountKeysOf(row)) {
        const entry = buckets.get(key);
        if (entry) entry.idxs.push(i);
        else buckets.set(key, { idxs: [i], display: key });
      }
    });
    const groups: DuplicateGroup[] = [];
    buckets.forEach(({ idxs, display }, key) => {
      if (idxs.length > 1) {
        groups.push({ key, displayValue: display, rowIndexes: idxs, count: idxs.length });
      }
    });
    groups.sort((a, b) => b.count - a.count);
    return groups;
  }

  const keyFn =
    field === 'nationalId'
      ? digitsKey
      : field === 'accountNational' || field === 'accountJamjam'
        ? accountKey
        : field === 'fullName'
          ? nameKey
          : normalizeText;

  const buckets = new Map<string, number[]>();
  rows.forEach((row, i) => {
    const key = keyFn(row.values[field] ?? '');
    if (key === '') {
      if (ignoreEmpty) return;
    }
    const arr = buckets.get(key);
    if (arr) arr.push(i);
    else buckets.set(key, [i]);
  });

  const groups: DuplicateGroup[] = [];
  buckets.forEach((idxs, key) => {
    if (idxs.length > 1) {
      groups.push({
        key,
        displayValue: rows[idxs[0]].values[field] || '(خالی)',
        rowIndexes: idxs,
        count: idxs.length,
      });
    }
  });
  // مرتب‌سازی: بیشترین تکرار اول
  groups.sort((a, b) => b.count - a.count);
  return groups;
}

/** ساخت مجموعهٔ کلیدهای تکراری برای استفاده در موتور شرط */
export function buildDuplicateKeySet(rows: RecordRow[], field: FieldId): Set<string> {
  const groups = findDuplicates(rows, field);
  return new Set(groups.map((g) => g.key));
}

// ---------------------------------------------------------------------------
// مقایسهٔ دو طرفه
// ---------------------------------------------------------------------------

export type MatchField = 'fullName' | 'nationalId' | 'bankAccount' | 'personnelCode';

export const MATCH_FIELD_LABELS: Record<MatchField, string> = {
  fullName: 'نام و نام خانوادگی',
  nationalId: 'کد ملی',
  bankAccount: 'شماره حساب',
  personnelCode: 'کد پرسنلی',
};

/** همهٔ شماره حساب‌های یک ردیف (اصلی، ملی و جام‌جم) به‌صورت کلید نرمال‌شده */
export function accountKeysOf(row: RecordRow): string[] {
  const keys = [
    accountKey(row.values.bankAccount ?? ''),
    accountKey(row.values.accountNational ?? ''),
    accountKey(row.values.accountJamjam ?? ''),
  ].filter((k) => k !== '');
  return Array.from(new Set(keys));
}

/** کلیدهای مقایسه برای یک ردیف؛ شماره حساب شامل هر سه نوع حساب است */
function keysForMatch(field: MatchField, row: RecordRow): string[] {
  if (field === 'bankAccount') return accountKeysOf(row);
  const val = row.values[field] ?? '';
  if (field === 'fullName') {
    const k = nameKey(val);
    return k ? [k] : [];
  }
  if (field === 'nationalId') {
    const k = digitsKey(val);
    return k ? [k] : [];
  }
  const k = accountKey(val);
  return k ? [k] : [];
}

export interface CompareResult {
  matchField: MatchField;
  /** فقط در فایل اول */
  onlyInA: RecordRow[];
  /** فقط در فایل دوم */
  onlyInB: RecordRow[];
  /** در هر دو */
  inBoth: Array<{ a: RecordRow; b: RecordRow }>;
  /** در فایل اول تکراری */
  duplicatesA: DuplicateGroup[];
  /** در فایل دوم تکراری */
  duplicatesB: DuplicateGroup[];
}

export function compareTwoSheets(
  rowsA: RecordRow[],
  rowsB: RecordRow[],
  matchField: MatchField
): CompareResult {
  const mapA = new Map<string, RecordRow[]>();
  const mapB = new Map<string, RecordRow[]>();

  const addToMap = (map: Map<string, RecordRow[]>, row: RecordRow) => {
    for (const key of keysForMatch(matchField, row)) {
      const arr = map.get(key);
      if (arr) {
        if (!arr.includes(row)) arr.push(row);
      } else {
        map.set(key, [row]);
      }
    }
  };

  rowsA.forEach((r) => addToMap(mapA, r));
  rowsB.forEach((r) => addToMap(mapB, r));

  const matchedAIndexes = new Set<number>();
  const matchedBIndexes = new Set<number>();
  const inBoth: Array<{ a: RecordRow; b: RecordRow }> = [];

  rowsA.forEach((a, ai) => {
    const keys = keysForMatch(matchField, a);
    for (const key of keys) {
      const candidates = mapB.get(key);
      if (!candidates || candidates.length === 0) continue;
      const partnerIndex = rowsB.indexOf(candidates[0]);
      const b = candidates[0];
      if (b) {
        inBoth.push({ a, b });
        matchedAIndexes.add(ai);
        matchedBIndexes.add(partnerIndex);
        // هر ردیف B فقط یک بار جفت می‌شود
        mapB.set(key, candidates.filter((c) => c !== b));
        break;
      }
    }
  });

  const onlyInA = rowsA.filter((_, i) => !matchedAIndexes.has(i));
  const onlyInB = rowsB.filter((_, i) => !matchedBIndexes.has(i));

  return {
    matchField,
    onlyInA,
    onlyInB,
    inBoth,
    duplicatesA: findDuplicates(rowsA, matchField),
    duplicatesB: findDuplicates(rowsB, matchField),
  };
}

// ---------------------------------------------------------------------------
// شماره‌گذاری حساب‌های جدید («شماره ۳» و ...)
// ---------------------------------------------------------------------------

export interface NewAccountAssignment {
  record: RecordRow;
  /** شمارهٔ ترتیبی تخصیص‌یافته */
  sequence: number;
  /** متن کامل شرح */
  label: string;
}

/**
 * برای هر رکوردی که شمارهٔ حساب ندارد (یا حساب جدید است) یک شمارهٔ ترتیبی جدید
 * از ادامهٔ بیشترین شمارهٔ موجود تولید می‌کند.
 */
export function assignNewAccountNumbers(
  rows: RecordRow[],
  existingNumbers: number[],
  startNumber?: number
): NewAccountAssignment[] {
  const maxExisting = existingNumbers.reduce(
    (max, n) => (Number.isFinite(n) && n > max ? n : max),
    0
  );
  let next = Math.max(startNumber ?? maxExisting + 1, 1);
  return rows.map((record) => {
    const seq = next;
    next += 1;
    return {
      record,
      sequence: seq,
      label: `شماره حساب ${seq}`,
    };
  });
}

// ---------------------------------------------------------------------------
// پشتیبان پارس شرط متنی (برای «کادر شرط»)
// ---------------------------------------------------------------------------

export interface ParsedCondition {
  field: FieldId | 'any';
  operator: ConditionOperator;
  value: string;
  value2: string;
}

/**
 * پارس شرط‌های ساده‌ای که کاربر در کادر می‌نویسد، مثلاً:
 *   حقوق > 20000000
 *   بانک = بانک ملی
 *   محل خدمت شامل تهران
 *   کد ملی تکراری
 *   نام خانوادگی = رضایی و محل خدمت = تهران
 */
export function parseNaturalCondition(input: string): {
  group: ConditionGroup;
  unparsed: string[];
} {
  const conditions: Condition[] = [];
  const unparsed: string[] = [];
  // یکسان‌سازی نیم‌فاصله و «تر از / تراز»
  const text = toEnglishDigits(input ?? '')
    .replace(/\u200c/g, '')
    .replace(/بزرگ\s*تر/g, 'بزرگتر')
    .replace(/کوچک\s*تر/g, 'کوچکتر')
    .replace(/بیش\s*تر/g, 'بیشتر')
    .replace(/کم\s*تر/g, 'کمتر')
    .trim();
  if (!text) return { group: { logic: 'and', conditions: [] }, unparsed: [] };

  const logic: 'and' | 'or' = /(^|\s)(یا|or)(\s|$)/i.test(text) ? 'or' : 'and';
  const segments = text
    .split(/\s+(?:و|and)\s+|[\n;]+/i)
    .map((s) => s.trim())
    .filter(Boolean);



  for (const seg of segments) {
    let matched = false;
    // روش ساده‌تر: عملگرها را در متن جست‌وجو کن
    const simpleOps: Array<{ token: string; op: ConditionOperator }> = [
      { token: '>=', op: 'greaterOrEqual' },
      { token: '<=', op: 'lessOrEqual' },
      { token: '!=', op: 'notEquals' },
      { token: '<>', op: 'notEquals' },
      { token: '=', op: 'equals' },
      { token: '>', op: 'greaterThan' },
      { token: '<', op: 'lessThan' },
    ];
    for (const { token, op } of simpleOps) {
      const idx = seg.indexOf(token);
      if (idx > 0) {
        const left = seg.slice(0, idx).trim();
        const right = seg.slice(idx + token.length).trim();
        const field = resolveFieldFromText(left);
        if (field && right) {
          conditions.push({
            id: `c-${conditions.length}`,
            field,
            operator: op,
            value: right,
            value2: '',
          });
          matched = true;
        }
        break;
      }
    }
    if (matched) continue;

    // عملگرهای واژه‌ای فارسی
    const wordOp = seg.match(
      /^(.*?)\s+(شامل|بزرگتر از|بزرگتر|کوچکتر از|کوچکتر|بیشتر از|کمتر از|مساوی|مساوی است با|نیست|تکراری)\s*(.*)$/
    );
    if (wordOp) {
      const field = resolveFieldFromText(wordOp[1]);
      const opWord = wordOp[2];
      const value = wordOp[3]?.trim() ?? '';
      const op: ConditionOperator =
        opWord === 'شامل'
          ? 'contains'
          : opWord === 'بزرگتر از' || opWord === 'بزرگتر' || opWord === 'بیشتر از'
            ? 'greaterThan'
            : opWord === 'کوچکتر از' || opWord === 'کوچکتر' || opWord === 'کمتر از'
              ? 'lessThan'
              : opWord === 'نیست'
                ? 'notEquals'
                : opWord === 'مساوی' || opWord === 'مساوی است با'
                  ? 'equals'
                  : 'isDuplicate';
      if (field) {
        conditions.push({ id: `c-${conditions.length}`, field, operator: op, value, value2: '' });
        continue;
      }
    }
    unparsed.push(seg);
  }

  return { group: { logic, conditions }, unparsed };
}

export function resolveFieldFromText(raw: string): FieldId | null {
  const text = normalizeText(raw);
  if (!text) return null;
  if (/کد\s*ملی|شماره\s*ملی/.test(text)) return 'nationalId';
  if (/کد\s*پرسنل/.test(text)) return 'personnelCode';
  if (/جام\s*جم/.test(text)) return 'accountJamjam';
  if (/حساب\s*ملی/.test(text)) return 'accountNational';
  if (/شماره\s*حساب|حساب|شبا/.test(text)) return 'bankAccount';
  if (/محل\s*خدمت|محل\s*کار/.test(text)) return 'workLocation';
  if (/نوع\s*شغل|نوع\s*استخدام|نوع\s*قرارداد/.test(text)) return 'jobType';
  if (/سمت|عنوان\s*شغل|شغل/.test(text)) return 'jobTitle';
  if (/واحد|بخش|دپارتمان/.test(text)) return 'department';
  if (/بانک/.test(text)) return 'bankName';
  if (/موبایل|همراه/.test(text)) return 'mobile';
  if (/نام\s*خانوادگی|فامیل/.test(text)) return 'lastName';
  if (/نام\s*و\s*نام\s*خانوادگی|نام\s*کامل|^نام$/.test(text)) return 'fullName';
  if (/مبلغ|حقوق|دستمزد|پرداختی/.test(text)) return 'amount';
  if (/وضعیت/.test(text)) return 'status';
  if (/توضیح|شرح/.test(text)) return 'description';
  return null;
}

/** توصیف انسانی یک شرط برای گزارش نهایی */
export function describeCondition(cond: Condition): string {
  const fieldLabel = cond.field === 'any' ? 'هر فیلد' : FIELD_LABELS[cond.field] ?? cond.field;
  const opLabel = OPERATOR_LABELS[cond.operator];
  if (cond.operator === 'between') {
    return `${fieldLabel} ${opLabel} ${cond.value} تا ${cond.value2}`;
  }
  if (cond.operator === 'isEmpty' || cond.operator === 'isNotEmpty' || cond.operator === 'isDuplicate' || cond.operator === 'isUnique') {
    return `${fieldLabel} ${opLabel}`;
  }
  return `${fieldLabel} ${opLabel} «${cond.value}»`;
}

export function describeConditionGroup(group: ConditionGroup): string {
  if (!group.conditions.length) return 'بدون شرط (همهٔ ردیف‌ها)';
  const joiner = group.logic === 'and' ? ' و ' : ' یا ';
  return group.conditions.map(describeCondition).join(joiner);
}
