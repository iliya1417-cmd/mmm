import React, { useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Employee,
  EmploymentType,
} from '../types/payroll';
import {
  EMPLOYMENT_TYPE_LABELS,
  getEmploymentTypeLabel,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/payroll';
import {
  buildWorkbookXlsx,
  downloadBytes,
  readSpreadsheetWorkbook,
  type OutSheetCell,
} from '../utils/fullXlsx';
import {
  FIELD_LABELS,
  buildRecords,
  mapColumns,
  type RecordRow,
} from '../utils/sheetCompare';

// ---------------------------------------------------------------------------
// تعریف فیلدهای دفترچهٔ پرسنلی
// ---------------------------------------------------------------------------

interface RosterField {
  id: string;
  label: string;
  width: number;
  source: 'personnelCode' | 'fullName' | 'nationalId' | 'jobTitle' | 'jobType' | 'department' | 'workLocation' | 'bankName' | 'bankAccount' | 'nationalAccount' | 'jamjamAccount' | 'mobile' | 'hireDate' | 'status' | 'custom';
  kind: 'text' | 'money';
  /** برای فیلدهای سفارشی (ردیف‌های حقوق) */
  customId?: string;
}

const BASE_ROSTER_FIELDS: RosterField[] = [
  { id: 'personnelCode', label: 'کد پرسنلی', width: 12, source: 'personnelCode', kind: 'text' },
  { id: 'fullName', label: 'نام و نام خانوادگی', width: 26, source: 'fullName', kind: 'text' },
  { id: 'nationalId', label: 'کد ملی', width: 14, source: 'nationalId', kind: 'text' },
  { id: 'jobType', label: 'نوع شغل', width: 16, source: 'jobType', kind: 'text' },
  { id: 'jobTitle', label: 'عنوان شغلی (سمت)', width: 24, source: 'jobTitle', kind: 'text' },
  { id: 'department', label: 'واحد / بخش', width: 18, source: 'department', kind: 'text' },
  { id: 'workLocation', label: 'محل خدمت', width: 18, source: 'workLocation', kind: 'text' },
  { id: 'nationalAccount', label: 'شماره حساب ملی', width: 26, source: 'nationalAccount', kind: 'text' },
  { id: 'jamjamAccount', label: 'شماره حساب جام‌جم', width: 26, source: 'jamjamAccount', kind: 'text' },
  { id: 'bankAccount', label: 'شماره حساب / شبا', width: 26, source: 'bankAccount', kind: 'text' },
  { id: 'bankName', label: 'نام بانک', width: 18, source: 'bankName', kind: 'text' },
  { id: 'mobile', label: 'تلفن همراه', width: 13, source: 'mobile', kind: 'text' },
  { id: 'hireDate', label: 'تاریخ استخدام', width: 12, source: 'hireDate', kind: 'text' },
  { id: 'status', label: 'وضعیت', width: 10, source: 'status', kind: 'text' },
];

const DEFAULT_CUSTOM_FIELDS: RosterField[] = [
  { id: 'custom-Right1', label: 'حقوق ۱', width: 14, source: 'custom', kind: 'money', customId: 'right1' },
  { id: 'custom-Right2', label: 'حقوق ۲', width: 14, source: 'custom', kind: 'money', customId: 'right2' },
  { id: 'custom-Right3', label: 'حقوق ۳ (شماره حساب ۳)', width: 18, source: 'custom', kind: 'money', customId: 'right3' },
];

interface RosterCustomValue {
  [employeeId: string]: {
    [customId: string]: string;
  };
}

const ROSTER_CUSTOM_STORAGE = 'persian_payroll_roster_custom_v1';

function loadCustomValues(): RosterCustomValue {
  try {
    const raw = localStorage.getItem(ROSTER_CUSTOM_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as RosterCustomValue) : {};
  } catch {
    return {};
  }
}

function saveCustomValues(v: RosterCustomValue) {
  try {
    localStorage.setItem(ROSTER_CUSTOM_STORAGE, JSON.stringify(v));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// تبدیل رکورد اکسل به Employee (برای ورود پرسنل از اکسل)
// ---------------------------------------------------------------------------

const EMPLOYMENT_HINTS: Array<{ re: RegExp; type: EmploymentType }> = [
  { re: /بازنشسته/, type: 'retired' },
  { re: /ماده\s*۲۸|ماده\s*28/, type: 'article-28' },
  { re: /ماده\s*۳۸|ماده\s*38/, type: 'article-38' },
  { re: /سروش/, type: 'sherkati-soroush' },
  { re: /شرکتی/, type: 'sherkati-soroush' },
  { re: /رسمی|شاغل|استخدام/, type: 'employed' },
];

function guessEmploymentType(raw: string): EmploymentType {
  for (const { re, type } of EMPLOYMENT_HINTS) {
    if (re.test(raw)) return type;
  }
  return 'custom';
}

function recordToEmployee(record: RecordRow, index: number): Omit<Employee, 'id'> {
  const v = record.values;
  const jobTypeRaw = v.jobType || v.jobTitle || '';
  return {
    personnelCode: v.personnelCode || String(5000 + index),
    fullName: v.fullName || [v.firstName, v.lastName].filter(Boolean).join(' ') || 'بدون نام',
    nationalId: v.nationalId || '',
    department: v.department || v.workLocation || 'ستاد مرکزی',
    jobTitle: v.jobTitle || v.jobType || 'کارشناس',
    workLocation: v.workLocation || v.department || 'ستاد مرکزی',
    mobileNumber: v.mobile || '',
    workPhone: v.workPhone || '',
    employmentType: guessEmploymentType(jobTypeRaw),
    baseMonthlySalary: 0,
    maritalStatus: 'single',
    childrenCount: 0,
    bankName: v.bankName || 'بانک ملی ایران',
    bankAccount: toEnglishDigits(v.bankAccount || ''),
    nationalAccount: toEnglishDigits(v.accountNational || ''),
    jamjamAccount: toEnglishDigits(v.accountJamjam || ''),
    hireDate: v.hireDate || '1405/01/01',
    isActive: true,
  };
}

// ---------------------------------------------------------------------------
// پروپ‌های صفحه
// ---------------------------------------------------------------------------

export interface PersonnelRosterPageProps {
  employees: Employee[];
  canManage: boolean;
  onAddEmployee: (emp: Omit<Employee, 'id'>) => void;
  onUpdateEmployee: (emp: Employee) => void;
  onImportEmployeesBatch: (next: Employee[]) => void;
}

export const PersonnelRosterPage: React.FC<PersonnelRosterPageProps> = ({
  employees,
  canManage,
  onAddEmployee,
  onUpdateEmployee,
  onImportEmployeesBatch,
}) => {
  const [search, setSearch] = useState('');
  const [selectedJobType, setSelectedJobType] = useState<string>('all');
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [customValues, setCustomValues] = useState<RosterCustomValue>(() => loadCustomValues());
  const [customFields, setCustomFields] = useState<RosterField[]>(DEFAULT_CUSTOM_FIELDS);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importRecords, setImportRecords] = useState<RecordRow[] | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const jobTypeOptions = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => set.add(getEmploymentTypeLabel(e.employmentType, e.customContractTitle)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [employees]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.workLocation) set.add(e.workLocation);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [employees]);

  const filtered = useMemo(() => {
    const q = search.trim();
    return employees.filter((e) => {
      if (selectedJobType !== 'all') {
        const jt = getEmploymentTypeLabel(e.employmentType, e.customContractTitle);
        if (jt !== selectedJobType) return false;
      }
      if (selectedLocation !== 'all' && e.workLocation !== selectedLocation) return false;
      if (!q) return true;
      const haystack = [
        e.fullName,
        e.personnelCode,
        e.nationalId,
        e.jobTitle,
        e.workLocation,
        e.bankAccount,
        e.nationalAccount,
        e.jamjamAccount,
        e.mobileNumber,
      ]
        .filter(Boolean)
        .join(' ');
      return haystack.includes(q) || haystack.replace(/ي/g, 'ی').includes(q.replace(/ي/g, 'ی'));
    });
  }, [employees, search, selectedJobType, selectedLocation]);

  const valueOfField = (emp: Employee, field: RosterField): string => {
    switch (field.source) {
      case 'personnelCode':
        return emp.personnelCode;
      case 'fullName':
        return emp.fullName;
      case 'nationalId':
        return emp.nationalId;
      case 'jobType':
        return getEmploymentTypeLabel(emp.employmentType, emp.customContractTitle);
      case 'jobTitle':
        return emp.jobTitle;
      case 'department':
        return emp.department;
      case 'workLocation':
        return emp.workLocation;
      case 'bankName':
        return emp.bankName;
      case 'bankAccount':
        return emp.bankAccount;
      case 'nationalAccount':
        return emp.nationalAccount ?? '';
      case 'jamjamAccount':
        return emp.jamjamAccount ?? '';
      case 'mobile':
        return emp.mobileNumber;
      case 'hireDate':
        return emp.hireDate;
      case 'status':
        return emp.isActive ? 'فعال' : 'غیرفعال';
      case 'custom':
        return customValues[emp.id]?.[field.customId ?? ''] ?? '';
      default:
        return '';
    }
  };

  const updateCustomValue = (employeeId: string, customId: string, value: string) => {
    setCustomValues((prev) => {
      const next: RosterCustomValue = {
        ...prev,
        [employeeId]: { ...(prev[employeeId] ?? {}), [customId]: value },
      };
      saveCustomValues(next);
      return next;
    });
  };

  const allFields = useMemo<RosterField[]>(() => [...BASE_ROSTER_FIELDS, ...customFields], [customFields]);

  const exportRoster = () => {
    const header: OutSheetCell[] = ['ردیف', ...allFields.map((f) => f.label)];
    const rows: OutSheetCell[][] = [header];
    filtered.forEach((emp, i) => {
      rows.push([
        i + 1,
        ...allFields.map((f) => {
          const raw = valueOfField(emp, f);
          if (f.kind === 'money') {
            const num = Number(toEnglishDigits(raw).replace(/[^\d.-]/g, ''));
            return Number.isFinite(num) ? num : 0;
          }
          return raw;
        }),
      ]);
    });
    // سطر جمع مبالغ با فرمول واقعی اکسل
    const moneyIndexes = allFields
      .map((f, i) => (f.kind === 'money' ? i + 2 : null))
      .filter((x): x is number => x !== null);
    if (moneyIndexes.length > 0 && filtered.length > 0) {
      const totalRow: OutSheetCell[] = ['جمع کل'];
      allFields.forEach((f) => {
        if (f.kind === 'money') {
          const letter = columnLetter(allFields.indexOf(f) + 2);
          totalRow.push({ f: `SUM(${letter}2:${letter}${filtered.length + 1})`, t: 'n' });
        } else {
          totalRow.push('');
        }
      });
      rows.push(totalRow);
    }
    const bytes = buildWorkbookXlsx([
      { name: 'دفترچه پرسنل', rows, colWidths: [6, ...allFields.map((f) => f.width)], rtl: true },
    ]);
    downloadBytes(bytes, 'دفترچه-جامع-پرسنل.xlsx');
  };

  const downloadImportTemplate = () => {
    const templateRows: OutSheetCell[][] = [
      [
        'کد پرسنلی',
        'نام و نام خانوادگی',
        'کد ملی',
        'نوع شغل',
        'عنوان شغلی',
        'واحد',
        'محل خدمت',
        'شماره حساب ملی',
        'شماره حساب جام‌جم',
        'شماره حساب',
        'نام بانک',
        'تلفن همراه',
        'تاریخ استخدام',
      ],
      [
        '1001',
        'علی رضایی',
        '0012345678',
        'رسمی (شاغل)',
        'کارشناس',
        'فنی',
        'ستاد مرکزی',
        'IR000000000000000000000001',
        'IR000000000000000000000002',
        'IR000000000000000000000003',
        'بانک ملی ایران',
        '09120000000',
        '1400/01/01',
      ],
    ];
    const bytes = buildWorkbookXlsx([
      { name: 'الگوی پرسنل', rows: templateRows, colWidths: [12, 26, 14, 16, 18, 14, 18, 28, 28, 28, 18, 14, 12], rtl: true },
    ]);
    downloadBytes(bytes, 'الگوی-ورود-پرسنل.xlsx');
  };

  const handleImportFile = async (file: File) => {
    const { workbook, error } = await readSpreadsheetWorkbook(file);
    if (error || workbook.sheets.length === 0) {
      setImportNotice(error ?? 'فایل خوانده نشد.');
      return;
    }
    const sheet = workbook.sheets[0];
    const header = sheet.rows[sheet.headerRowIndex] ?? [];
    const parsed = mapColumns(header, header.length, sheet.name, sheet.headerRowIndex);
    const records = buildRecords(parsed, sheet.rows.slice(sheet.headerRowIndex + 1));
    setImportRecords(records);
    setImportFileName(file.name);
    setImportNotice(null);
    setShowImportPanel(true);
  };

  const applyImport = (mode: 'append' | 'replace') => {
    if (!importRecords) return;
    const newEmps: Employee[] = importRecords.map((r, i) => ({
      ...recordToEmployee(r, i),
      id: `emp-import-${Date.now()}-${i}`,
    }));
    if (mode === 'replace') {
      onImportEmployeesBatch(newEmps);
    } else {
      const existingIds = new Set(employees.map((e) => e.id));
      onImportEmployeesBatch([
        ...employees,
        ...newEmps.map((e) => ({
          ...e,
          id: existingIds.has(e.id) ? `${e.id}-${Math.random().toString(36).slice(2, 7)}` : e.id,
        })),
      ]);
    }
    setShowImportPanel(false);
    setImportRecords(null);
    setImportNotice(
      mode === 'replace'
        ? `${toPersianDigits(newEmps.length)} پرسنل جایگزین شد.`
        : `${toPersianDigits(newEmps.length)} پرسنل افزوده شد.`
    );
  };

  const addCustomField = () => {
    const label = newFieldLabel.trim();
    if (!label) return;
    const id = `custom-${Date.now()}`;
    setCustomFields((prev) => [
      ...prev,
      { id, label, width: 14, source: 'custom', kind: 'money', customId: id },
    ]);
    setNewFieldLabel('');
  };

  return (
    <div className="space-y-4">
      {/* نوار بالا */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center">
            <Users className="w-4 h-4 text-indigo-700" aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">دفترچه جامع پرسنل</div>
            <div className="text-[11px] text-slate-500">
              همهٔ اطلاعات پرسنل بر اساس نوع شغل، کد ملی، محل خدمت و شماره حساب‌ها (ملی، جام‌جم، جدید)
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls,.xlsm,.xlsb,.csv,.tsv,.ods"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={downloadImportTemplate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            الگوی اکسل
          </button>
          <button
            type="button"
            disabled={!canManage}
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-40 rounded-md"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            ورود از اکسل
          </button>
          <button
            type="button"
            onClick={exportRoster}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-40 rounded-md"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            خروجی اکسل دفترچه
          </button>
          <button
            type="button"
            disabled={!canManage}
            onClick={() => setShowAddForm(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-md"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            پرسنل جدید
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          {importNotice}
          <button type="button" onClick={() => setImportNotice(null)} className="ms-auto text-emerald-700">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* فیلترها */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در نام، کد ملی، شماره حساب، محل خدمت..."
            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          />
        </div>
        <label className="text-[11px] text-slate-600 flex items-center gap-1.5">
          <Briefcase className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          نوع شغل:
          <select
            value={selectedJobType}
            onChange={(e) => setSelectedJobType(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white max-w-[160px]"
          >
            <option value="all">همه</option>
            {jobTypeOptions.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] text-slate-600 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          محل خدمت:
          <select
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white max-w-[160px]"
          >
            <option value="all">همه</option>
            {locationOptions.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <span className="text-[11px] px-2 py-1 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 font-semibold">
          {toPersianDigits(filtered.length)} از {toPersianDigits(employees.length)} نفر
        </span>
        {(search || selectedJobType !== 'all' || selectedLocation !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedJobType('all');
              setSelectedLocation('all');
            }}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-700"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            پاک کردن فیلتر
          </button>
        )}
      </div>

      {/* افزودن ستون سفارشی */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-700">ردیف‌های حقوقی سفارشی (اعداد و ارقام برای هر شخص):</span>
        <div className="flex flex-wrap gap-1.5">
          {customFields.map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-indigo-200 bg-indigo-50 text-[10.5px] text-indigo-900 font-medium"
            >
              {f.label}
              <button
                type="button"
                onClick={() => setCustomFields((prev) => prev.filter((x) => x.id !== f.id))}
                className="text-indigo-500 hover:text-rose-700"
                title="حذف ستون"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1.5 ms-auto">
          <input
            type="text"
            value={newFieldLabel}
            onChange={(e) => setNewFieldLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addCustomField();
            }}
            placeholder="نام ردیف جدید، مثلاً «پرداختی ۳»"
            className="rounded border border-slate-300 px-2 py-1.5 text-[11px] bg-white w-48"
          />
          <button
            type="button"
            onClick={addCustomField}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[11px] font-semibold text-indigo-900"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            افزودن ردیف
          </button>
        </div>
      </div>

      {/* جدول پرسنل */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-auto max-h-[560px]">
          <table className="w-full text-[11px] text-right">
            <thead className="sticky top-0 bg-slate-100 z-10">
              <tr>
                <th className="px-2 py-2 font-semibold text-slate-600 border-b border-slate-200 whitespace-nowrap">#</th>
                {allFields.map((f) => (
                  <th key={f.id} className="px-2 py-2 font-semibold text-slate-600 border-b border-slate-200 whitespace-nowrap">
                    {f.label}
                  </th>
                ))}
                {canManage && (
                  <th className="px-2 py-2 font-semibold text-slate-600 border-b border-slate-200 whitespace-nowrap">ویرایش</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((emp, i) => (
                <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="px-2 py-1.5 text-slate-400 font-mono-num">{toPersianDigits(i + 1)}</td>
                  {allFields.map((f) => {
                    if (f.source === 'custom') {
                      return (
                        <td key={f.id} className="px-1 py-1">
                          <input
                            type="text"
                            value={customValues[emp.id]?.[f.customId ?? ''] ?? ''}
                            onChange={(e) => updateCustomValue(emp.id, f.customId ?? '', e.target.value)}
                            placeholder="—"
                            className="w-24 rounded border border-transparent hover:border-slate-300 focus:border-indigo-400 px-1.5 py-1 text-[11px] bg-transparent focus:bg-white font-mono-num"
                          />
                        </td>
                      );
                    }
                    const val = valueOfField(emp, f);
                    const isAccount = ['bankAccount', 'nationalAccount', 'jamjamAccount'].includes(f.source);
                    return (
                      <td
                        key={f.id}
                        className={`px-2 py-1.5 whitespace-nowrap max-w-[240px] truncate ${
                          isAccount ? 'font-mono-num text-slate-600' : 'text-slate-700'
                        }`}
                        title={val}
                      >
                        {val || <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                  {canManage && (
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => setEditEmployee(emp)}
                        className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-teal-800"
                      >
                        <Edit3 className="w-3 h-3" aria-hidden="true" />
                        ویرایش
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={allFields.length + 2} className="px-3 py-10 text-center text-slate-500">
                    پرسنلی با این فیلترها یافت نشد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* پنل پیش‌نمایش ورود اکسل */}
      {showImportPanel && importRecords && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowImportPanel(false)} aria-hidden="true" />
          <div className="relative w-full max-w-4xl bg-white rounded-lg border border-slate-200 shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-slate-900">پیش‌نمایش ورود پرسنل از اکسل</div>
                <div className="text-[11px] text-slate-500">{importFileName} — {toPersianDigits(importRecords.length)} ردیف</div>
              </div>
              <button type="button" onClick={() => setShowImportPanel(false)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-3">
              <table className="w-full text-[11px] text-right">
                <thead className="bg-slate-100 sticky top-0">
                  <tr>
                    <th className="px-2 py-1.5 border-b border-slate-200">ردیف</th>
                    <th className="px-2 py-1.5 border-b border-slate-200">{FIELD_LABELS.fullName}</th>
                    <th className="px-2 py-1.5 border-b border-slate-200">{FIELD_LABELS.nationalId}</th>
                    <th className="px-2 py-1.5 border-b border-slate-200">{FIELD_LABELS.jobTitle}</th>
                    <th className="px-2 py-1.5 border-b border-slate-200">{FIELD_LABELS.workLocation}</th>
                    <th className="px-2 py-1.5 border-b border-slate-200">{FIELD_LABELS.bankAccount}</th>
                  </tr>
                </thead>
                <tbody>
                  {importRecords.slice(0, 100).map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-2 py-1.5 text-slate-400 font-mono-num">{toPersianDigits(i + 1)}</td>
                      <td className="px-2 py-1.5">{r.values.fullName || <span className="text-rose-500">نامشخص</span>}</td>
                      <td className="px-2 py-1.5 font-mono-num">{r.values.nationalId || '—'}</td>
                      <td className="px-2 py-1.5">{r.values.jobTitle || '—'}</td>
                      <td className="px-2 py-1.5">{r.values.workLocation || '—'}</td>
                      <td className="px-2 py-1.5 font-mono-num">{r.values.bankAccount || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportPanel(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => applyImport('append')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded"
              >
                افزودن به فهرست فعلی
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
              >
                جایگزینی کل فهرست پرسنل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* فرم افزودن پرسنل */}
      {showAddForm && (
        <AddEmployeeModal
          onClose={() => setShowAddForm(false)}
          onSave={(emp) => {
            onAddEmployee(emp);
            setShowAddForm(false);
            setImportNotice('پرسنل جدید افزوده شد.');
          }}
        />
      )}

      {/* فرم ویرایش پرسنل */}
      {editEmployee && (
        <EditEmployeeModal
          employee={editEmployee}
          onClose={() => setEditEmployee(null)}
          onSave={(emp) => {
            onUpdateEmployee(emp);
            setEditEmployee(null);
            setImportNotice('اطلاعات پرسنل به‌روزرسانی شد.');
          }}
        />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// کمکی: تبدیل شماره ستون به حرف اکسل
// ---------------------------------------------------------------------------

export function columnLetter(colIndexOneBased: number): string {
  let n = colIndexOneBased;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

// ---------------------------------------------------------------------------
// فرم افزودن پرسنل (سبک)
// ---------------------------------------------------------------------------

interface AddEmployeeModalProps {
  onClose: () => void;
  onSave: (emp: Omit<Employee, 'id'>) => void;
}

const AddEmployeeModal: React.FC<AddEmployeeModalProps> = ({ onClose, onSave }) => {
  const [form, setForm] = useState<Omit<Employee, 'id'>>({
    personnelCode: '',
    fullName: '',
    nationalId: '',
    department: 'ستاد مرکزی',
    jobTitle: '',
    workLocation: 'ستاد مرکزی تهران',
    mobileNumber: '',
    workPhone: '',
    employmentType: 'employed',
    baseMonthlySalary: 0,
    maritalStatus: 'single',
    childrenCount: 0,
    bankName: 'بانک ملی ایران',
    bankAccount: '',
    nationalAccount: '',
    jamjamAccount: '',
    hireDate: '1405/01/01',
    isActive: true,
  });
  const [err, setErr] = useState<string | null>(null);

  const set = <K extends keyof Omit<Employee, 'id'>>(key: K, value: Omit<Employee, 'id'>[K]) =>
    setForm((s) => ({ ...s, [key]: value }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-lg bg-white rounded-lg border border-slate-200 shadow-xl max-h-[90vh] flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">افزودن پرسنل جدید</span>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              ['personnelCode', 'کد پرسنلی'],
              ['fullName', 'نام و نام خانوادگی'],
              ['nationalId', 'کد ملی'],
              ['jobTitle', 'عنوان شغلی (سمت)'],
              ['department', 'واحد / بخش'],
              ['workLocation', 'محل خدمت'],
              ['nationalAccount', 'شماره حساب ملی'],
              ['jamjamAccount', 'شماره حساب جام‌جم'],
              ['bankAccount', 'شماره حساب / شبا'],
              ['mobileNumber', 'تلفن همراه'],
              ['hireDate', 'تاریخ استخدام'],
            ] as Array<[keyof Omit<Employee, 'id'>, string]>
          ).map(([key, label]) => (
            <label key={key} className="text-[11px] text-slate-600">
              {label}
              <input
                type="text"
                value={String(form[key] ?? '')}
                onChange={(e) => set(key, e.target.value as never)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
              />
            </label>
          ))}
          <label className="text-[11px] text-slate-600">
            نوع شغل
            <select
              value={form.employmentType}
              onChange={(e) => set('employmentType', e.target.value as EmploymentType)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
            >
              {(Object.keys(EMPLOYMENT_TYPE_LABELS) as EmploymentType[]).map((t) => (
                <option key={t} value={t}>
                  {EMPLOYMENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] text-slate-600">
            نام بانک
            <input
              type="text"
              value={form.bankName}
              onChange={(e) => set('bankName', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
            />
          </label>
        </div>
        {err && <div className="px-4 pb-2 text-[11px] text-rose-700">{err}</div>}
        <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded">
            انصراف
          </button>
          <button
            type="button"
            onClick={() => {
              if (!form.fullName.trim()) {
                setErr('نام و نام خانوادگی الزامی است.');
                return;
              }
              onSave({
                ...form,
                nationalAccount: toEnglishDigits(form.nationalAccount ?? ''),
                jamjamAccount: toEnglishDigits(form.jamjamAccount ?? ''),
                bankAccount: toEnglishDigits(form.bankAccount),
              });
            }}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded"
          >
            ثبت پرسنل
          </button>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// فرم ویرایش پرسنل
// ---------------------------------------------------------------------------

interface EditEmployeeModalProps {
  employee: Employee;
  onClose: () => void;
  onSave: (emp: Employee) => void;
}

const EditEmployeeModal: React.FC<EditEmployeeModalProps> = ({ employee, onClose, onSave }) => {
  const [form, setForm] = useState<Employee>({ ...employee });
  const set = <K extends keyof Employee>(key: K, value: Employee[K]) =>
    setForm((s) => ({ ...s, [key]: value }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-lg bg-white rounded-lg border border-slate-200 shadow-xl max-h-[90vh] flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">ویرایش اطلاعات: {employee.fullName}</span>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              ['personnelCode', 'کد پرسنلی'],
              ['fullName', 'نام و نام خانوادگی'],
              ['nationalId', 'کد ملی'],
              ['jobTitle', 'عنوان شغلی (سمت)'],
              ['department', 'واحد / بخش'],
              ['workLocation', 'محل خدمت'],
              ['nationalAccount', 'شماره حساب ملی'],
              ['jamjamAccount', 'شماره حساب جام‌جم'],
              ['bankAccount', 'شماره حساب / شبا'],
              ['bankName', 'نام بانک'],
              ['mobileNumber', 'تلفن همراه'],
              ['hireDate', 'تاریخ استخدام'],
            ] as Array<[keyof Employee, string]>
          ).map(([key, label]) => (
            <label key={key} className="text-[11px] text-slate-600">
              {label}
              <input
                type="text"
                value={String(form[key] ?? '')}
                onChange={(e) => set(key, e.target.value as never)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
              />
            </label>
          ))}
          <label className="text-[11px] text-slate-600">
            نوع شغل
            <select
              value={form.employmentType}
              onChange={(e) => set('employmentType', e.target.value as EmploymentType)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
            >
              {(Object.keys(EMPLOYMENT_TYPE_LABELS) as EmploymentType[]).map((t) => (
                <option key={t} value={t}>
                  {EMPLOYMENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded">
            انصراف
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                ...form,
                nationalAccount: toEnglishDigits(form.nationalAccount ?? ''),
                jamjamAccount: toEnglishDigits(form.jamjamAccount ?? ''),
                bankAccount: toEnglishDigits(form.bankAccount),
              })
            }
            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded"
          >
            ذخیره تغییرات
          </button>
        </div>
      </div>
    </div>
  );
};
