import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  ListFilter,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { Employee } from '../types/payroll';
import { formatMoney, toPersianDigits } from '../utils/payroll';
import type { SheetTable } from '../utils/fullXlsx';
import {
  buildWorkbookXlsx,
  downloadBytes,
  isSpreadsheetFile,
  readSpreadsheetWorkbook,
  sanitizeSheetName,
  type OutSheetCell,
} from '../utils/fullXlsx';
import {
  FIELD_LABELS,
  MATCH_FIELD_LABELS,
  NUMBER_OPERATORS,
  OPERATOR_LABELS,
  TEXT_OPERATORS,
  buildDuplicateKeySet,
  buildRecords,
  compareTwoSheets,
  describeConditionGroup,
  evaluateConditionGroup,
  findDuplicates,
  mapColumns,
  parseNaturalCondition,
  type Condition,
  type ConditionGroup,
  type ConditionOperator,
  type FieldId,
  type MatchField,
  type RecordRow,
} from '../utils/sheetCompare';

// ---------------------------------------------------------------------------
// کمکی‌ها
// ---------------------------------------------------------------------------

const ALL_FIELDS: FieldId[] = [
  'fullName',
  'firstName',
  'lastName',
  'personnelCode',
  'nationalId',
  'jobTitle',
  'jobType',
  'department',
  'workLocation',
  'bankName',
  'bankAccount',
  'accountNational',
  'accountJamjam',
  'mobile',
  'workPhone',
  'hireDate',
  'status',
  'amount',
  'description',
];

const DUPLICATE_FIELDS: FieldId[] = [
  'fullName',
  'nationalId',
  'bankAccount',
  'accountNational',
  'accountJamjam',
  'personnelCode',
  'mobile',
];

interface LoadedFile {
  file: File;
  sheets: SheetTable[];
  selectedSheetIndex: number;
  records: RecordRow[];
  columnCount: number;
  error?: string;
}

function emptyCondition(index: number): Condition {
  return {
    id: `cond-${Date.now()}-${index}`,
    field: 'any',
    operator: 'contains',
    value: '',
    value2: '',
  };
}

interface RowsTableProps {
  records: RecordRow[];
  title: string;
  tone: 'sky' | 'amber' | 'emerald' | 'rose' | 'slate';
  maxRows?: number;
  /** ستون‌های قابل نمایش */
  fields?: FieldId[];
}

const TONE_CLASSES: Record<RowsTableProps['tone'], { chip: string; head: string }> = {
  sky: { chip: 'bg-sky-100 text-sky-800 border-sky-200', head: 'bg-sky-50' },
  amber: { chip: 'bg-amber-100 text-amber-900 border-amber-200', head: 'bg-amber-50' },
  emerald: { chip: 'bg-emerald-100 text-emerald-900 border-emerald-200', head: 'bg-emerald-50' },
  rose: { chip: 'bg-rose-100 text-rose-900 border-rose-200', head: 'bg-rose-50' },
  slate: { chip: 'bg-slate-100 text-slate-700 border-slate-200', head: 'bg-slate-50' },
};

const DISPLAY_FIELDS: FieldId[] = [
  'fullName',
  'nationalId',
  'jobTitle',
  'workLocation',
  'bankName',
  'bankAccount',
  'accountNational',
  'accountJamjam',
  'amount',
];

const RowsTable: React.FC<RowsTableProps> = ({ records, title, tone, maxRows = 300, fields }) => {
  const [expanded, setExpanded] = useState(false);
  const cols = fields ?? DISPLAY_FIELDS;
  const shown = expanded ? records : records.slice(0, maxRows);
  const toneCls = TONE_CLASSES[tone];

  if (records.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
        {title}: ردیفی وجود ندارد
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className={`px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 ${toneCls.head}`}>
        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${toneCls.chip}`}>
            {toPersianDigits(records.length)} ردیف
          </span>
          <span className="text-xs font-semibold text-slate-800">{title}</span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-[11px] text-slate-600 hover:text-slate-900 underline"
        >
          {expanded ? 'نمایش کمتر' : `نمایش کامل (${toPersianDigits(records.length)})`}
        </button>
      </div>
      <div className="overflow-auto max-h-[420px]">
        <table className="w-full text-[11px] text-right">
          <thead className="sticky top-0 bg-slate-100 z-10">
            <tr>
              <th className="px-2 py-1.5 font-semibold text-slate-600 border-b border-slate-200 whitespace-nowrap">سطر</th>
              {cols.map((f) => (
                <th key={f} className="px-2 py-1.5 font-semibold text-slate-600 border-b border-slate-200 whitespace-nowrap">
                  {FIELD_LABELS[f]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.sourceRow}-${i}`} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-2 py-1.5 text-slate-400 font-mono-num">{toPersianDigits(r.sourceRow)}</td>
                {cols.map((f) => {
                  const v = r.values[f] ?? '';
                  return (
                    <td key={f} className="px-2 py-1.5 text-slate-700 whitespace-nowrap max-w-[220px] truncate" title={v}>
                      {f === 'amount' && v ? formatMoney(Number(v.replace(/[^\d.-]/g, '')) || 0) : v || '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!expanded && records.length > maxRows && (
        <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
          {toPersianDigits(records.length - maxRows)} ردیف دیگر نمایش داده نشده است.
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// کامپوننت فرآپلود فایل
// ---------------------------------------------------------------------------

interface FileDropProps {
  label: string;
  hint: string;
  loaded: LoadedFile | null;
  accent: 'sky' | 'amber';
  onLoad: (file: File) => void;
  onClear: () => void;
  onSheetChange: (index: number) => void;
}

const FileDrop: React.FC<FileDropProps> = ({
  label,
  hint,
  loaded,
  accent,
  onLoad,
  onClear,
  onSheetChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!isSpreadsheetFile(file)) {
      alert('فقط فایل‌های اکسل (xlsx, xls) یا CSV پذیرفته می‌شوند.');
      return;
    }
    onLoad(file);
  };

  const accentBorder = accent === 'sky' ? 'border-sky-300 bg-sky-50/60' : 'border-amber-300 bg-amber-50/60';
  const accentText = accent === 'sky' ? 'text-sky-800' : 'text-amber-800';

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className={`px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between ${accentBorder}`}>
        <div className="flex items-center gap-2">
          <FileSpreadsheet className={`w-4 h-4 ${accentText}`} aria-hidden="true" />
          <span className={`text-xs font-bold ${accentText}`}>{label}</span>
        </div>
        {loaded && (
          <button type="button" onClick={onClear} className="text-[11px] text-slate-500 hover:text-rose-700 inline-flex items-center gap-1">
            <X className="w-3 h-3" aria-hidden="true" />
            حذف فایل
          </button>
        )}
      </div>
      <div className="p-3 space-y-2.5">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.xlsm,.xlsb,.csv,.tsv,.ods"
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {!loaded ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={`w-full rounded-lg border-2 border-dashed px-4 py-6 flex flex-col items-center gap-2 transition-colors ${
              dragOver ? 'border-teal-400 bg-teal-50' : 'border-slate-300 hover:border-teal-400 hover:bg-slate-50'
            }`}
          >
            <Upload className="w-6 h-6 text-slate-400" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-700">فایل اکسل را اینجا رها کنید یا کلیک کنید</span>
            <span className="text-[11px] text-slate-500">{hint}</span>
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-medium text-slate-800" title={loaded.file.name}>
                {loaded.file.name}
              </span>
              <span className="shrink-0 text-slate-500">
                {toPersianDigits(loaded.records.length)} ردیف • {toPersianDigits(loaded.columnCount)} ستون
              </span>
            </div>
            {loaded.error && (
              <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                {loaded.error}
              </div>
            )}
            {loaded.sheets.length > 1 && (
              <label className="block text-[11px] text-slate-600">
                برگه (Sheet):
                <select
                  value={loaded.selectedSheetIndex}
                  onChange={(e) => onSheetChange(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white"
                >
                  {loaded.sheets.map((s, i) => (
                    <option key={`${s.name}-${i}`} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// صفحهٔ اصلی
// ---------------------------------------------------------------------------

type TabId = 'compare' | 'conditions' | 'duplicates' | 'accounts';

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'compare', label: 'مقایسه دو فایل', icon: ArrowLeftRight },
  { id: 'conditions', label: 'کادر شرط', icon: Filter },
  { id: 'duplicates', label: 'تکراری‌ها', icon: Copy },
  { id: 'accounts', label: 'شماره‌های جدید', icon: Plus },
];

export interface ExcelComparePageProps {
  employees: Employee[];
  canUse: boolean;
}

export const ExcelComparePage: React.FC<ExcelComparePageProps> = ({ employees, canUse }) => {
  const [activeTab, setActiveTab] = useState<TabId>('compare');
  const [fileA, setFileA] = useState<LoadedFile | null>(null);
  const [fileB, setFileB] = useState<LoadedFile | null>(null);
  const [matchField, setMatchField] = useState<MatchField>('nationalId');
  const [duplicateField, setDuplicateField] = useState<FieldId>('nationalId');
  const [conditionGroup, setConditionGroup] = useState<ConditionGroup>({ logic: 'and', conditions: [] });
  const [naturalText, setNaturalText] = useState('');
  const [conditionSearch, setConditionSearch] = useState('');
  const [accountSource, setAccountSource] = useState<'A' | 'B' | 'employees'>('employees');
  const [accountStart, setAccountStart] = useState('');
  const [accountRowsMode, setAccountRowsMode] = useState<'missing' | 'all'>('missing');

  const rebuildRecords = useCallback((loaded: LoadedFile, sheetIndex: number): LoadedFile => {
    const sheet = loaded.sheets[sheetIndex];
    if (!sheet) return { ...loaded, selectedSheetIndex: sheetIndex, records: [], columnCount: 0 };
    const header = sheet.rows[sheet.headerRowIndex] ?? [];
    const headers = Array.from({ length: Math.max(...sheet.rows.map((r: string[]) => r.length), header.length) }).map(
      (_, i) => header[i] ?? ''
    );
    const parsed = mapColumns(headers, headers.length, sheet.name, sheet.headerRowIndex);
    const records = buildRecords(parsed, sheet.rows.slice(sheet.headerRowIndex + 1));
    return {
      ...loaded,
      selectedSheetIndex: sheetIndex,
      records,
      columnCount: headers.length,
    };
  }, []);

  const handleLoadA = async (file: File) => {
    const { workbook } = await readSpreadsheetWorkbook(file);
    const first = workbook.sheets[0];
    setFileA({
      file,
      sheets: workbook.sheets,
      selectedSheetIndex: 0,
      records: [],
      columnCount: 0,
    });
    // بارگذاری مجدد با رکوردها
    if (first) {
      const header = first.rows[first.headerRowIndex] ?? [];
      const parsed = mapColumns(header, header.length, first.name, first.headerRowIndex);
      setFileA({
        file,
        sheets: workbook.sheets,
        selectedSheetIndex: 0,
        records: buildRecords(parsed, first.rows.slice(first.headerRowIndex + 1)),
        columnCount: header.length,
      });
    }
  };

  const handleLoadB = async (file: File) => {
    const { workbook } = await readSpreadsheetWorkbook(file);
    const first = workbook.sheets[0];
    setFileB({
      file,
      sheets: workbook.sheets,
      selectedSheetIndex: 0,
      records: [],
      columnCount: 0,
    });
    if (first) {
      const header = first.rows[first.headerRowIndex] ?? [];
      const parsed = mapColumns(header, header.length, first.name, first.headerRowIndex);
      setFileB({
        file,
        sheets: workbook.sheets,
        selectedSheetIndex: 0,
        records: buildRecords(parsed, first.rows.slice(first.headerRowIndex + 1)),
        columnCount: header.length,
      });
    }
  };

  // ----- نتیجه مقایسه
  const compareResult = useMemo(() => {
    if (!fileA?.records.length || !fileB?.records.length) return null;
    return compareTwoSheets(fileA.records, fileB.records, matchField);
  }, [fileA, fileB, matchField]);

  // ----- مجموعه کلیدهای تکراری برای موتور شرط
  const duplicateSets = useMemo(() => {
    const sets: Partial<Record<FieldId, Set<string>>> = {};
    const allRows = [...(fileA?.records ?? []), ...(fileB?.records ?? [])];
    for (const f of DUPLICATE_FIELDS) {
      sets[f] = buildDuplicateKeySet(allRows, f);
    }
    return sets;
  }, [fileA, fileB]);

  const conditionContext = useMemo(() => ({ duplicateKeysByField: duplicateSets }), [duplicateSets]);

  const conditionResultsA = useMemo(() => {
    if (!fileA?.records.length) return [];
    return fileA.records.filter((r) => evaluateConditionGroup(conditionGroup, r, conditionContext));
  }, [fileA, conditionGroup, conditionContext]);

  const conditionResultsB = useMemo(() => {
    if (!fileB?.records.length) return [];
    return fileB.records.filter((r) => evaluateConditionGroup(conditionGroup, r, conditionContext));
  }, [fileB, conditionGroup, conditionContext]);

  const searchedConditionA = useMemo(() => {
    if (!conditionSearch.trim()) return conditionResultsA;
    const q = conditionSearch.trim();
    return conditionResultsA.filter((r) =>
      Object.values(r.values).some((v) => v.includes(q))
    );
  }, [conditionResultsA, conditionSearch]);

  const searchedConditionB = useMemo(() => {
    if (!conditionSearch.trim()) return conditionResultsB;
    const q = conditionSearch.trim();
    return conditionResultsB.filter((r) =>
      Object.values(r.values).some((v) => v.includes(q))
    );
  }, [conditionResultsB, conditionSearch]);

  const duplicateGroupsA = useMemo(
    () => (fileA?.records.length ? findDuplicates(fileA.records, duplicateField) : []),
    [fileA, duplicateField]
  );
  const duplicateGroupsB = useMemo(
    () => (fileB?.records.length ? findDuplicates(fileB.records, duplicateField) : []),
    [fileB, duplicateField]
  );

  // ----- شماره‌های حساب جدید
  const existingAccountNumbers = useMemo(() => {
    const nums: number[] = [];
    const push = (v: string) => {
      const n = Number(v.replace(/[^\d]/g, ''));
      if (Number.isFinite(n) && n > 0) nums.push(n);
    };
    employees.forEach((e) => {
      push(e.bankAccount || '');
    });
    (fileA?.records ?? []).forEach((r) => {
      if (r.values.bankAccount) push(r.values.bankAccount);
      if (r.values.accountJamjam) push(r.values.accountJamjam);
    });
    (fileB?.records ?? []).forEach((r) => {
      if (r.values.bankAccount) push(r.values.bankAccount);
      if (r.values.accountJamjam) push(r.values.accountJamjam);
    });
    return nums;
  }, [employees, fileA, fileB]);

  const accountSourceRows = useMemo(() => {
    if (accountSource === 'A') return fileA?.records ?? [];
    if (accountSource === 'B') return fileB?.records ?? [];
    return [];
  }, [accountSource, fileA, fileB]);

  const newAccountRows = useMemo(() => {
    const base = Math.max(
      0,
      ...existingAccountNumbers.map((n) => (Number.isFinite(n) ? n : 0))
    );
    let next = Number(accountStart.replace(/[^\d]/g, '')) || base + 1;
    const rows = accountRowsMode === 'missing'
      ? accountSourceRows.filter(
          (r) => !r.values.bankAccount && !r.values.accountNational && !r.values.accountJamjam
        )
      : accountSourceRows;
    return rows.map((record, i) => ({
      record,
      sequence: next + i,
    }));
  }, [accountSourceRows, existingAccountNumbers, accountStart, accountRowsMode]);

  const totalRows = (fileA?.records.length ?? 0) + (fileB?.records.length ?? 0);

  const downloadReport = () => {
    const sheets = [];
    const generatedAt = new Date().toLocaleString('fa-IR');
    const summaryLines: OutSheetCell[][] = [
      ['گزارش تحلیل و مقایسه اکسل'],
      ['تاریخ تهیه', generatedAt],
      [],
      ['فایل اول', fileA?.file.name ?? '—', 'تعداد ردیف', toPersianDigits(fileA?.records.length ?? 0)],
      ['فایل دوم', fileB?.file.name ?? '—', 'تعداد ردیف', toPersianDigits(fileB?.records.length ?? 0)],
      [],
      ['معیار مقایسه', MATCH_FIELD_LABELS[matchField]],
      ['فقط در فایل اول', toPersianDigits(compareResult?.onlyInA.length ?? 0)],
      ['فقط در فایل دوم', toPersianDigits(compareResult?.onlyInB.length ?? 0)],
      ['مشترک در هر دو', toPersianDigits(compareResult?.inBoth.length ?? 0)],
      [],
      ['شرط اعمال‌شده', describeConditionGroup(conditionGroup)],
      ['تعداد مطابق شرط (اول)', toPersianDigits(conditionResultsA.length)],
      ['تعداد مطابق شرط (دوم)', toPersianDigits(conditionResultsB.length)],
    ];
    sheets.push({ name: 'خلاصه گزارش', rows: summaryLines, colWidths: [28, 40, 18, 14] });

    const buildRows = (records: RecordRow[]): OutSheetCell[][] => {
      if (!records.length) return [['ردیفی وجود ندارد']];
      const header: OutSheetCell[] = ['سطر اصلی', ...ALL_FIELDS.map((f) => FIELD_LABELS[f])];
      return [header, ...records.map((r) => [r.sourceRow, ...ALL_FIELDS.map((f) => r.values[f] ?? '')])];
    };

    if (compareResult) {
      sheets.push({ name: 'فقط در فایل اول', rows: buildRows(compareResult.onlyInA) });
      sheets.push({ name: 'فقط در فایل دوم', rows: buildRows(compareResult.onlyInB) });
      sheets.push({
        name: 'مشترکین',
        rows: [
          ['سطر اول', 'نام اول', 'کد ملی اول', 'حساب اول', 'سطر دوم', 'نام دوم', 'کد ملی دوم', 'حساب دوم'],
          ...compareResult.inBoth.map(({ a, b }) => [
            a.sourceRow,
            a.values.fullName,
            a.values.nationalId,
            a.values.bankAccount,
            b.sourceRow,
            b.values.fullName,
            b.values.nationalId,
            b.values.bankAccount,
          ]),
        ],
      });
    }

    sheets.push({
      name: 'نتیجه شرط (فایل اول)',
      rows: buildRows(conditionResultsA),
    });
    sheets.push({ name: 'نتیجه شرط (فایل دوم)', rows: buildRows(conditionResultsB) });

    const dupRows: OutSheetCell[][] = [
      ['فیلد بررسی‌شده', FIELD_LABELS[duplicateField]],
      [],
      ['فایل', 'تعداد گروه تکراری', 'تعداد ردیف‌های درگیر'],
      [
        'فایل اول',
        toPersianDigits(duplicateGroupsA.length),
        toPersianDigits(duplicateGroupsA.reduce((s, g) => s + g.count, 0)),
      ],
      [
        'فایل دوم',
        toPersianDigits(duplicateGroupsB.length),
        toPersianDigits(duplicateGroupsB.reduce((s, g) => s + g.count, 0)),
      ],
      [],
      ['فایل', 'مقدار', 'تعداد تکرار', 'شماره سطرها'],
    ];
    for (const g of duplicateGroupsA) {
      dupRows.push(['فایل اول', g.displayValue, g.count, g.rowIndexes.map((i) => fileA!.records[i]?.sourceRow ?? '').join('، ')]);
    }
    for (const g of duplicateGroupsB) {
      dupRows.push(['فایل دوم', g.displayValue, g.count, g.rowIndexes.map((i) => fileB!.records[i]?.sourceRow ?? '').join('، ')]);
    }
    sheets.push({ name: 'تکراری‌ها', rows: dupRows });

    if (newAccountRows.length > 0) {
      sheets.push({
        name: 'شماره‌های جدید',
        rows: [
          ['شماره جدید', 'نام', 'کد ملی', 'محل خدمت', 'شماره حساب قبلی', 'شماره جام‌جم قبلی'],
          ...newAccountRows.map(({ record, sequence }) => [
            sequence,
            record.values.fullName,
            record.values.nationalId,
            record.values.workLocation,
            record.values.bankAccount,
            record.values.accountJamjam,
          ]),
        ],
      });
    }

    // برگهٔ فرمول‌دار: جمع مبالغ گروه‌های تکراری
    const formulaSheetRows: OutSheetCell[][] = [
      ['گزارش فرمول‌دار اکسل'],
      ['شماره ردیف', 'نام', 'شماره حساب', 'مبلغ', 'تعداد تکرار نام', 'جمع مبالغ هم‌نام'],
    ];
    conditionResultsA.slice(0, 200).forEach((r, i) => {
      const excelRow = i + 2;
      formulaSheetRows.push([
        i + 1,
        r.values.fullName,
        r.values.bankAccount,
        Number(r.values.amount.replace(/[^\d.-]/g, '')) || 0,
        {
          f: `COUNTIF(B:B,B${excelRow})`,
          t: 'n',
        },
        {
          f: `SUMIF(B:B,B${excelRow},D:D)`,
          t: 'n',
        },
      ]);
    });
    sheets.push({ name: 'فرمول‌های اکسل', rows: formulaSheetRows, colWidths: [10, 28, 30, 16, 18, 20] });

    const bytes = buildWorkbookXlsx(sheets.map((s) => ({ ...s, rtl: true })));
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBytes(bytes, `گزارش-تحلیل-اکسل-${stamp}.xlsx`);
  };

  if (!canUse) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
        برای استفاده از تحلیل اکسل، دسترسی «گزارش‌دهی» یا «مدیریت» لازم است.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* نوار بالا */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">تحلیل و مقایسه دو فایل اکسل</div>
            <div className="text-[11px] text-slate-500">
              مقایسهٔ اسامی، کد ملی، شماره حساب‌ها، حذف تکراری‌ها و اعمال شرط سفارشی
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={downloadReport}
          disabled={totalRows === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          دانلود گزارش نهایی اکسل
        </button>
      </div>

      {/* تب‌ها */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors ${
                isActive ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* فایل‌ها همیشه بالای صفحه */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <FileDrop
          label="فایل اکسل اول (مبدأ)"
          hint="فرمت‌های xlsx / xls / csv"
          loaded={fileA}
          accent="sky"
          onLoad={handleLoadA}
          onClear={() => setFileA(null)}
          onSheetChange={(i) => setFileA((prev) => (prev ? rebuildRecords(prev, i) : prev))}
        />
        <FileDrop
          label="فایل اکسل دوم (مقایسه)"
          hint="فرمت‌های xlsx / xls / csv"
          loaded={fileB}
          accent="amber"
          onLoad={handleLoadB}
          onClear={() => setFileB(null)}
          onSheetChange={(i) => setFileB((prev) => (prev ? rebuildRecords(prev, i) : prev))}
        />
      </div>

      {/* ---------------- تب مقایسه ---------------- */}
      {activeTab === 'compare' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">معیار مقایسه:</label>
            <select
              value={matchField}
              onChange={(e) => setMatchField(e.target.value as MatchField)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              {(Object.keys(MATCH_FIELD_LABELS) as MatchField[]).map((f) => (
                <option key={f} value={f}>
                  {MATCH_FIELD_LABELS[f]}
                </option>
              ))}
            </select>
            {compareResult && (
              <div className="flex flex-wrap gap-1.5 ms-auto text-[11px]">
                <span className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-900 font-semibold">
                  مشترک: {toPersianDigits(compareResult.inBoth.length)}
                </span>
                <span className="px-2 py-1 rounded border border-sky-200 bg-sky-50 text-sky-900 font-semibold">
                  فقط اول: {toPersianDigits(compareResult.onlyInA.length)}
                </span>
                <span className="px-2 py-1 rounded border border-amber-200 bg-amber-50 text-amber-900 font-semibold">
                  فقط دوم: {toPersianDigits(compareResult.onlyInB.length)}
                </span>
              </div>
            )}
          </div>

          {!compareResult ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white py-12 text-center">
              <Layers className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
              <p className="text-xs text-slate-500">
                برای شروع، هر دو فایل اکسل را بارگذاری کنید.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <RowsTable records={compareResult.onlyInA} title="فقط در فایل اول" tone="sky" />
              <RowsTable records={compareResult.onlyInB} title="فقط در فایل دوم" tone="amber" />
              <div className="rounded-lg border border-emerald-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  <span className="text-xs font-bold text-emerald-900">
                    مشترک در هر دو ({toPersianDigits(compareResult.inBoth.length)})
                  </span>
                </div>
                <div className="overflow-auto max-h-[360px]">
                  <table className="w-full text-[11px] text-right">
                    <thead className="sticky top-0 bg-slate-100">
                      <tr>
                        <th className="px-2 py-1.5 border-b border-slate-200">نام (اول)</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">کد ملی (اول)</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">حساب (اول)</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">نام (دوم)</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">کد ملی (دوم)</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">حساب (دوم)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compareResult.inBoth.map(({ a, b }, i) => (
                        <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-2 py-1.5 text-slate-700">{a.values.fullName || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num text-slate-600">{a.values.nationalId || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num text-slate-600 max-w-[180px] truncate">{a.values.bankAccount || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700">{b.values.fullName || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num text-slate-600">{b.values.nationalId || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num text-slate-600 max-w-[180px] truncate">{b.values.bankAccount || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- تب کادر شرط ---------------- */}
      {activeTab === 'conditions' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-900">کادر شرط — شرط خود را بنویسید</span>
            </div>

            {/* شرط سریع متنی */}
            <div className="rounded-md border border-teal-200 bg-teal-50/50 p-2.5 space-y-2">
              <label className="text-[11px] font-semibold text-teal-900 block">
                نوشتن شرط با زبان ساده (مثلاً: «حقوق بزرگ‌تر از 20000000» یا «محل خدمت شامل تهران و کد ملی تکراری»)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={naturalText}
                  onChange={(e) => setNaturalText(e.target.value)}
                  placeholder="حقوق > 20000000 و محل خدمت شامل تهران"
                  className="flex-1 rounded border border-teal-300 px-2.5 py-2 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseNaturalCondition(naturalText);
                    if (parsed.group.conditions.length > 0) {
                      setConditionGroup(parsed.group);
                      setConditionSearch('');
                    } else {
                      alert('شرط قابل تشخیص نبود. از دکمه «افزودن شرط» استفاده کنید یا نمونهٔ راهنما را ببینید.');
                    }
                  }}
                  className="px-3 py-2 rounded bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  اعمال این شرط
                </button>
              </div>
            </div>

            {/* شرط‌های ساختاریافته */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-600">ترکیب شرط‌ها:</span>
                <div className="inline-flex rounded border border-slate-300 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setConditionGroup((g) => ({ ...g, logic: 'and' }))}
                    className={`px-2.5 py-1 text-[11px] font-semibold ${
                      conditionGroup.logic === 'and' ? 'bg-teal-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    همه با هم (و)
                  </button>
                  <button
                    type="button"
                    onClick={() => setConditionGroup((g) => ({ ...g, logic: 'or' }))}
                    className={`px-2.5 py-1 text-[11px] font-semibold border-s border-slate-300 ${
                      conditionGroup.logic === 'or' ? 'bg-teal-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    هر کدام (یا)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConditionGroup((g) => ({
                      ...g,
                      conditions: [...g.conditions, emptyCondition(g.conditions.length)],
                    }))
                  }
                  className="ms-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  افزودن شرط
                </button>
              </div>

              {conditionGroup.conditions.length === 0 ? (
                <div className="rounded border border-dashed border-slate-300 py-6 text-center text-[11px] text-slate-500">
                  هنوز شرطی اضافه نشده است. با دکمه «افزودن شرط» یک سطر شرط بسازید.
                </div>
              ) : (
                <div className="space-y-2">
                  {conditionGroup.conditions.map((cond, idx) => (
                    <div key={cond.id} className="rounded border border-slate-200 bg-slate-50/60 p-2 flex flex-wrap items-end gap-2">
                      <span className="text-[11px] font-bold text-slate-500 pt-1.5">{toPersianDigits(idx + 1)}.</span>
                      <label className="text-[11px] text-slate-600">
                        فیلد
                        <select
                          value={cond.field}
                          onChange={(e) => {
                            const field = e.target.value as FieldId | 'any';
                            setConditionGroup((g) => ({
                              ...g,
                              conditions: g.conditions.map((c) =>
                                c.id === cond.id ? { ...c, field } : c
                              ),
                            }));
                          }}
                          className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white min-w-[150px]"
                        >
                          <option value="any">هر فیلد</option>
                          {ALL_FIELDS.map((f) => (
                            <option key={f} value={f}>
                              {FIELD_LABELS[f]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-[11px] text-slate-600">
                        عملگر
                        <select
                          value={cond.operator}
                          onChange={(e) => {
                            const operator = e.target.value as ConditionOperator;
                            setConditionGroup((g) => ({
                              ...g,
                              conditions: g.conditions.map((c) =>
                                c.id === cond.id ? { ...c, operator } : c
                              ),
                            }));
                          }}
                          className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white min-w-[130px]"
                        >
                          {(cond.field === 'amount' || cond.field === 'personnelCode'
                            ? NUMBER_OPERATORS
                            : [...TEXT_OPERATORS, 'greaterThan', 'lessThan', 'between'] as ConditionOperator[]
                          ).map((op) => (
                            <option key={op} value={op}>
                              {OPERATOR_LABELS[op]}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!['isEmpty', 'isNotEmpty', 'isDuplicate', 'isUnique'].includes(cond.operator) && (
                        <label className="text-[11px] text-slate-600 flex-1 min-w-[140px]">
                          مقدار
                          <input
                            type="text"
                            value={cond.value}
                            onChange={(e) => {
                              const value = e.target.value;
                              setConditionGroup((g) => ({
                                ...g,
                                conditions: g.conditions.map((c) =>
                                  c.id === cond.id ? { ...c, value } : c
                                ),
                              }));
                            }}
                            placeholder={cond.operator === 'inList' ? 'با ویرگول جدا کنید' : 'مثلاً تهران'}
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white"
                          />
                        </label>
                      )}
                      {cond.operator === 'between' && (
                        <label className="text-[11px] text-slate-600">
                          تا
                          <input
                            type="text"
                            value={cond.value2}
                            onChange={(e) => {
                              const value2 = e.target.value;
                              setConditionGroup((g) => ({
                                ...g,
                                conditions: g.conditions.map((c) =>
                                  c.id === cond.id ? { ...c, value2 } : c
                                ),
                              }));
                            }}
                            className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white w-[110px]"
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConditionGroup((g) => ({
                            ...g,
                            conditions: g.conditions.filter((c) => c.id !== cond.id),
                          }))
                        }
                        className="mb-0.5 p-1.5 rounded text-rose-600 hover:bg-rose-50"
                        title="حذف شرط"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-md bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700">
              <span className="font-semibold">شرط فعلی: </span>
              {describeConditionGroup(conditionGroup)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListFilter className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-900">نتیجهٔ اعمال شرط</span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200 font-semibold">
                  اول: {toPersianDigits(conditionResultsA.length)} — دوم: {toPersianDigits(conditionResultsB.length)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={conditionSearch}
                  onChange={(e) => setConditionSearch(e.target.value)}
                  placeholder="جستجو در نتیجه..."
                  className="rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white w-44"
                />
                <button
                  type="button"
                  onClick={() => {
                    setConditionGroup({ logic: 'and', conditions: [] });
                    setNaturalText('');
                    setConditionSearch('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-700"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  پاک کردن شرط
                </button>
              </div>
            </div>
            <RowsTable records={searchedConditionA} title="مطابق شرط — فایل اول" tone="emerald" />
            <RowsTable records={searchedConditionB} title="مطابق شرط — فایل دوم" tone="emerald" />
          </div>
        </div>
      )}

      {/* ---------------- تب تکراری‌ها ---------------- */}
      {activeTab === 'duplicates' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">بررسی تکراری بودن بر اساس:</label>
            <select
              value={duplicateField}
              onChange={(e) => setDuplicateField(e.target.value as FieldId)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              {DUPLICATE_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {FIELD_LABELS[f]}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500 ms-auto">
              نام‌ها و شماره حساب‌ها با نرمال‌سازی مقایسه می‌شوند (ی/ک، فاصله، ارقام فارسی)
            </span>
          </div>

          {!fileA && !fileB ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500">
              ابتدا فایل‌های اکسل را بارگذاری کنید.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {[
                { key: 'A' as const, groups: duplicateGroupsA, label: 'فایل اول', tone: 'sky' as const },
                { key: 'B' as const, groups: duplicateGroupsB, label: 'فایل دوم', tone: 'amber' as const },
              ].map(({ key, groups, label, tone }) => {
                const loaded = key === 'A' ? fileA : fileB;
                const toneCls = TONE_CLASSES[tone];
                return (
                  <div key={key} className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <div className={`px-3.5 py-2.5 border-b border-slate-200 ${toneCls.head} flex items-center justify-between`}>
                      <span className="text-xs font-bold text-slate-800">{label}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded border ${toneCls.chip} font-semibold`}>
                        {toPersianDigits(groups.length)} گروه تکراری
                      </span>
                    </div>
                    {groups.length === 0 ? (
                      <div className="p-5 text-center text-[11px] text-slate-500">
                        <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" aria-hidden="true" />
                        هیچ مقدار تکراری در این فیلد یافت نشد.
                      </div>
                    ) : (
                      <div className="overflow-auto max-h-[420px] divide-y divide-slate-100">
                        {groups.map((g, gi) => (
                          <div key={`${g.key}-${gi}`} className="p-2.5">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-[11px] font-bold text-slate-800 truncate" title={g.displayValue}>
                                {g.displayValue}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold shrink-0">
                                {toPersianDigits(g.count)} بار
                              </span>
                            </div>
                            <div className="space-y-1">
                              {g.rowIndexes.map((ri) => {
                                const rec = loaded?.records[ri];
                                if (!rec) return null;
                                return (
                                  <div key={ri} className="text-[10.5px] text-slate-600 bg-slate-50 rounded px-2 py-1">
                                    سطر {toPersianDigits(rec.sourceRow)}: {rec.values.fullName || '—'}
                                    {rec.values.jobTitle ? ` • ${rec.values.jobTitle}` : ''}
                                    {rec.values.workLocation ? ` • ${rec.values.workLocation}` : ''}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const rowsOut: OutSheetCell[][] = [
                ['فایل', 'مقدار تکراری', 'تعداد تکرار', 'شماره سطرها', 'اسامی'],
              ];
              for (const g of duplicateGroupsA) {
                rowsOut.push([
                  'فایل اول',
                  g.displayValue,
                  g.count,
                  g.rowIndexes.map((i) => fileA!.records[i]?.sourceRow ?? '').join('، '),
                  g.rowIndexes.map((i) => fileA!.records[i]?.values.fullName ?? '').join('، '),
                ]);
              }
              for (const g of duplicateGroupsB) {
                rowsOut.push([
                  'فایل دوم',
                  g.displayValue,
                  g.count,
                  g.rowIndexes.map((i) => fileB!.records[i]?.sourceRow ?? '').join('، '),
                  g.rowIndexes.map((i) => fileB!.records[i]?.values.fullName ?? '').join('، '),
                ]);
              }
              const bytes = buildWorkbookXlsx([
                {
                  name: `تکراری ${sanitizeSheetName(FIELD_LABELS[duplicateField])}`,
                  rows: rowsOut,
                  colWidths: [12, 30, 12, 30, 40],
                  rtl: true,
                },
              ]);
              downloadBytes(bytes, `تکراری‌ها-${FIELD_LABELS[duplicateField]}.xlsx`);
            }}
            disabled={duplicateGroupsA.length + duplicateGroupsB.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-40 rounded-md"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            دانلود اکسل تکراری‌ها
          </button>
        </div>
      )}

      {/* ---------------- تب شماره‌های جدید ---------------- */}
      {activeTab === 'accounts' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-900">تخصیص شماره حساب جدید (شماره ۳ و بعد)</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              برای افرادی که شماره حساب ملی و جام‌جم ندارند، شماره‌ای جدید و منحصربه‌فرد از ادامهٔ بیشترین
              شمارهٔ موجود اختصاص داده می‌شود تا بتوانید اعداد و ارقام (مبلغ، پرداختی و ...) را برایشان ثبت کنید.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-[11px] text-slate-600">
                منبع افراد
                <select
                  value={accountSource}
                  onChange={(e) => setAccountSource(e.target.value as 'A' | 'B' | 'employees')}
                  className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white"
                >
                  <option value="employees">پرسنل سامانه ({toPersianDigits(employees.length)} نفر)</option>
                  <option value="A">فایل اکسل اول</option>
                  <option value="B">فایل اکسل دوم</option>
                </select>
              </label>
              <label className="text-[11px] text-slate-600">
                فقط افراد بدون شماره
                <select
                  value={accountRowsMode}
                  onChange={(e) => setAccountRowsMode(e.target.value as 'missing' | 'all')}
                  className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white"
                >
                  <option value="missing">بله، فقط بدون شماره</option>
                  <option value="all">خیر، همهٔ افراد</option>
                </select>
              </label>
              <label className="text-[11px] text-slate-600">
                شروع شماره از
                <input
                  type="text"
                  value={accountStart}
                  onChange={(e) => setAccountStart(e.target.value)}
                  placeholder="خودکار"
                  className="mt-1 block rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white w-32"
                />
              </label>
              <span className="text-[11px] text-slate-500">
                بیشترین شمارهٔ موجود: {toPersianDigits(Math.max(0, ...existingAccountNumbers))}
              </span>
            </div>
          </div>

          {accountSource === 'employees' ? (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-600" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-800">
                  پرسنل بدون شماره حساب (ملی یا جام‌جم)
                </span>
              </div>
              <div className="overflow-auto max-h-[420px]">
                <table className="w-full text-[11px] text-right">
                  <thead className="sticky top-0 bg-slate-100">
                    <tr>
                      <th className="px-2 py-1.5 border-b border-slate-200">نام</th>
                      <th className="px-2 py-1.5 border-b border-slate-200">کد ملی</th>
                      <th className="px-2 py-1.5 border-b border-slate-200">محل خدمت</th>
                      <th className="px-2 py-1.5 border-b border-slate-200">حساب ملی</th>
                      <th className="px-2 py-1.5 border-b border-slate-200">حساب جام‌جم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees
                      .filter((e) => !e.bankAccount && !e.nationalAccount && !e.jamjamAccount)
                      .map((e) => (
                        <tr key={e.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-2 py-1.5">{e.fullName}</td>
                          <td className="px-2 py-1.5 font-mono-num">{e.nationalId || '—'}</td>
                          <td className="px-2 py-1.5">{e.workLocation || '—'}</td>
                          <td className="px-2 py-1.5 text-rose-600">ندارد</td>
                          <td className="px-2 py-1.5 text-rose-600">ندارد</td>
                        </tr>
                      ))}
                    {employees.filter((e) => !e.bankAccount && !e.nationalAccount && !e.jamjamAccount).length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                          همهٔ پرسنل شماره حساب دارند.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    شماره‌های اختصاص‌یافته ({toPersianDigits(newAccountRows.length)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const bytes = buildWorkbookXlsx([
                        {
                          name: 'شماره‌های جدید',
                          rows: [
                            ['شماره جدید', 'نام', 'کد ملی', 'محل خدمت', 'شماره حساب قبلی', 'شماره جام‌جم قبلی', 'توضیحات'],
                            ...newAccountRows.map(({ record, sequence }) => [
                              sequence,
                              record.values.fullName,
                              record.values.nationalId,
                              record.values.workLocation,
                              record.values.bankAccount,
                              record.values.accountJamjam,
                              '',
                            ]),
                          ],
                          colWidths: [12, 30, 14, 20, 26, 26, 24],
                          rtl: true,
                        },
                      ]);
                      downloadBytes(bytes, 'شماره‌های-جدید-حساب.xlsx');
                    }}
                    disabled={newAccountRows.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-40 rounded"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    دانلود اکسل
                  </button>
                </div>
                <div className="overflow-auto max-h-[420px]">
                  <table className="w-full text-[11px] text-right">
                    <thead className="sticky top-0 bg-slate-100">
                      <tr>
                        <th className="px-2 py-1.5 border-b border-slate-200">شماره جدید</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">نام</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">کد ملی</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">محل خدمت</th>
                        <th className="px-2 py-1.5 border-b border-slate-200">حساب قبلی</th>
                      </tr>
                    </thead>
                    <tbody>
                      {newAccountRows.map(({ record, sequence }, i) => (
                        <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-2 py-1.5 font-bold text-teal-800 font-mono-num">{toPersianDigits(sequence)}</td>
                          <td className="px-2 py-1.5">{record.values.fullName || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num">{record.values.nationalId || '—'}</td>
                          <td className="px-2 py-1.5">{record.values.workLocation || '—'}</td>
                          <td className="px-2 py-1.5 font-mono-num text-slate-500">{record.values.bankAccount || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* راهنما */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex items-start gap-2 text-[11px] text-slate-600 leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-slate-700">نکته:</span> برنامه سرستون‌ها را خودکار تشخیص می‌دهد
            (نام، کد ملی، شماره حساب، محل خدمت، بانک و ...). اگر فایل شما چند برگه دارد، می‌توانید در بخش هر فایل
            برگهٔ دلخواه را انتخاب کنید. برای اعمال شرط به هر دو فایل، از تب «کادر شرط» استفاده کنید.
          </div>
        </div>
      </div>
    </div>
  );
};
