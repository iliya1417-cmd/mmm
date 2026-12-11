import type { Employee, ManualSalaryPayment } from '../types/payroll';
import { toEnglishDigits } from './payroll';

/* ------------------------------------------------------------------ */
/* 1) Field catalog                                                    */
/* ------------------------------------------------------------------ */

export type StudioFieldId =
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'nationalId'
  | 'personnelCode'
  | 'jobType'
  | 'jobTitle'
  | 'department'
  | 'workLocation'
  | 'employmentType'
  | 'accountNational'
  | 'accountJamjam'
  | 'accountSoroush'
  | 'accountOther'
  | 'sheba'
  | 'bankName'
  | 'mobileNumber'
  | 'workPhone'
  | 'maritalStatus'
  | 'childrenCount'
  | 'hireDate'
  | 'isActive';

export type AccountFieldId = Extract<StudioFieldId, `account${string}`> | 'sheba';

export interface StudioFieldDefinition {
  id: StudioFieldId;
  label: string;
  shortLabel: string;
  group: 'identity' | 'job' | 'bank' | 'contact' | 'other';
  kind: 'text' | 'name' | 'nationalId' | 'code' | 'account' | 'date' | 'number';
}

export const STUDIO_FIELDS: ReadonlyArray<StudioFieldDefinition> = [
  { id: 'firstName', label: 'نام', shortLabel: 'نام', group: 'identity', kind: 'name' },
  { id: 'lastName', label: 'نام خانوادگی', shortLabel: 'فامیلی', group: 'identity', kind: 'name' },
  { id: 'fullName', label: 'نام و نام خانوادگی', shortLabel: 'نام کامل', group: 'identity', kind: 'name' },
  { id: 'nationalId', label: 'کد ملی', shortLabel: 'کد ملی', group: 'identity', kind: 'nationalId' },
  { id: 'personnelCode', label: 'کد پرسنلی', shortLabel: 'کد پرسنلی', group: 'identity', kind: 'code' },
  { id: 'jobType', label: 'نوع شغل', shortLabel: 'نوع شغل', group: 'job', kind: 'text' },
  { id: 'jobTitle', label: 'عنوان شغلی / سمت', shortLabel: 'سمت', group: 'job', kind: 'text' },
  { id: 'department', label: 'واحد / دپارتمان', shortLabel: 'واحد', group: 'job', kind: 'text' },
  { id: 'workLocation', label: 'محل خدمت', shortLabel: 'محل خدمت', group: 'job', kind: 'text' },
  { id: 'employmentType', label: 'نوع همکاری / قرارداد', shortLabel: 'قرارداد', group: 'job', kind: 'text' },
  { id: 'accountNational', label: 'شماره حساب ملی', shortLabel: 'حساب ملی', group: 'bank', kind: 'account' },
  { id: 'accountJamjam', label: 'شماره حساب جام جم', shortLabel: 'حساب جام جم', group: 'bank', kind: 'account' },
  { id: 'accountSoroush', label: 'شماره حساب سروش', shortLabel: 'حساب سروش', group: 'bank', kind: 'account' },
  { id: 'accountOther', label: 'شماره حساب سایر / اصلی', shortLabel: 'حساب سایر', group: 'bank', kind: 'account' },
  { id: 'sheba', label: 'شبا (IR)', shortLabel: 'شبا', group: 'bank', kind: 'account' },
  { id: 'bankName', label: 'نام بانک', shortLabel: 'بانک', group: 'bank', kind: 'text' },
  { id: 'mobileNumber', label: 'شماره موبایل', shortLabel: 'موبایل', group: 'contact', kind: 'code' },
  { id: 'workPhone', label: 'تلفن محل کار', shortLabel: 'تلفن کار', group: 'contact', kind: 'code' },
  { id: 'maritalStatus', label: 'وضعیت تأهل', shortLabel: 'تأهل', group: 'other', kind: 'text' },
  { id: 'childrenCount', label: 'تعداد فرزندان', shortLabel: 'فرزند', group: 'other', kind: 'number' },
  { id: 'hireDate', label: 'تاریخ استخدام', shortLabel: 'استخدام', group: 'other', kind: 'date' },
  { id: 'isActive', label: 'وضعیت پرسنلی', shortLabel: 'وضعیت', group: 'other', kind: 'text' },
];

export const STUDIO_FIELD_BY_ID: Record<StudioFieldId, StudioFieldDefinition> =
  STUDIO_FIELDS.reduce(
    (acc, field) => {
      acc[field.id] = field;
      return acc;
    },
    {} as Record<StudioFieldId, StudioFieldDefinition>
  );

export const ACCOUNT_FIELDS: ReadonlyArray<StudioFieldDefinition> = STUDIO_FIELDS.filter(
  (f) => f.kind === 'account'
);

/** Canonical header labels written into the master workbook (recognized on import). */
export const STUDIO_HEADER_ALIASES: Record<StudioFieldId, ReadonlyArray<string>> = {
  firstName: ['نام', 'نام کوچک'],
  lastName: ['نام خانوادگی', 'فامیلی', 'نام‌خانوادگی'],
  fullName: ['نام و نام خانوادگی', 'نام کامل', 'نام کارمند'],
  nationalId: ['کد ملی', 'شماره ملی', 'کدملی'],
  personnelCode: ['کد پرسنلی', 'کد پرسنل', 'شماره پرسنلی'],
  jobType: ['نوع شغل', 'گروه شغلی', 'نوع استخدام شغلی'],
  jobTitle: ['عنوان شغلی', 'سمت', 'سمت شغلی', 'شغل'],
  department: ['واحد', 'دپارتمان', 'دپارتمان / واحد', 'معاونت'],
  workLocation: ['محل خدمت', 'محل کار'],
  employmentType: ['نوع همکاری', 'نوع قرارداد', 'قرارداد'],
  accountNational: ['شماره حساب ملی', 'حساب ملی', 'حساب ملی (بانک ملی)'],
  accountJamjam: ['شماره حساب جام جم', 'حساب جام جم', 'جام جم'],
  accountSoroush: ['شماره حساب سروش', 'حساب سروش', 'سروش'],
  accountOther: ['شماره حساب سایر', 'حساب اصلی', 'شماره حساب', 'حساب بانکی'],
  sheba: ['شبا', 'شماره شبا', 'شماره حساب / شبا', 'IR'],
  bankName: ['نام بانک', 'بانک'],
  mobileNumber: ['شماره موبایل', 'موبایل', 'همراه'],
  workPhone: ['تلفن محل کار', 'تلفن', 'تلفن ثابت'],
  maritalStatus: ['وضعیت تأهل', 'وضعیت تاهل', 'تأهل', 'تاهل'],
  childrenCount: ['تعداد فرزندان', 'فرزند', 'اولاد'],
  hireDate: ['تاریخ استخدام', 'تاریخ آغاز همکاری'],
  isActive: ['وضعیت پرسنلی', 'وضعیت', 'فعال/غیرفعال'],
};

/* ------------------------------------------------------------------ */
/* 2) Master personnel record                                          */
/* ------------------------------------------------------------------ */

export interface MasterAccount {
  fieldId: AccountFieldId;
  label: string;
  number: string;
  /** Manual salaries entered per account (e.g. «شماره ۳» داخل نام حساب) */
  amounts: number[];
}

export interface MasterPersonnel {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  nationalId: string;
  personnelCode: string;
  jobType: string;
  jobTitle: string;
  department: string;
  workLocation: string;
  employmentType: string;
  bankName: string;
  mobileNumber: string;
  workPhone: string;
  maritalStatus: string;
  childrenCount: number;
  hireDate: string;
  isActive: boolean;
  accounts: MasterAccount[];
  /** Legacy fields kept so the record can be written back into the payroll app. */
  legacyEmployeeId?: string;
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const cleaned = fullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { firstName: '', lastName: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  employed: 'رسمی',
  retired: 'بازنشسته',
  'article-28': 'ماده ۲۸',
  'article-38': 'ماده ۳۸',
  'sherkati-soroush': 'شرکتی سروش',
  custom: 'سایر',
};

export function makeMasterId(seed = ''): string {
  return `mp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${seed}`.slice(0, 60);
}

export function emptyMasterPerson(): MasterPersonnel {
  return {
    id: makeMasterId(),
    firstName: '',
    lastName: '',
    fullName: '',
    nationalId: '',
    personnelCode: '',
    jobType: '',
    jobTitle: '',
    department: '',
    workLocation: '',
    employmentType: '',
    bankName: '',
    mobileNumber: '',
    workPhone: '',
    maritalStatus: '',
    childrenCount: 0,
    hireDate: '',
    isActive: true,
    accounts: ACCOUNT_FIELDS.map((f) => ({
      fieldId: f.id as AccountFieldId,
      label: f.label,
      number: '',
      amounts: [],
    })),
  };
}

/** Creates a master record from a payroll employee, preserving account data. */
export function masterFromEmployee(emp: Employee): MasterPersonnel {
  const { firstName, lastName } = splitFullName(emp.fullName);
  const account = emptyMasterPerson().accounts;
  const bankAccount = toEnglishDigits((emp.bankAccount ?? '').trim());
  const isSheba = /^IR/i.test(bankAccount);
  return {
    ...emptyMasterPerson(),
    id: `master-${emp.id}`,
    legacyEmployeeId: emp.id,
    firstName,
    lastName,
    fullName: emp.fullName.trim(),
    nationalId: toEnglishDigits(emp.nationalId.trim()),
    personnelCode: toEnglishDigits(emp.personnelCode.trim()),
    jobType: emp.department || emp.jobTitle || '',
    jobTitle: emp.jobTitle,
    department: emp.department,
    workLocation: emp.workLocation,
    employmentType: emp.customContractTitle?.trim() || EMPLOYMENT_TYPE_LABELS[emp.employmentType] || '',
    bankName: emp.bankName,
    mobileNumber: toEnglishDigits(emp.mobileNumber ?? ''),
    workPhone: toEnglishDigits(emp.workPhone ?? ''),
    maritalStatus: emp.maritalStatus === 'married' ? 'متاهل' : 'مجرد',
    childrenCount: Math.max(0, emp.childrenCount ?? 0),
    hireDate: toEnglishDigits(emp.hireDate ?? ''),
    isActive: emp.isActive,
    accounts: account.map((acc) =>
      acc.fieldId === 'accountOther' && !isSheba
        ? { ...acc, number: bankAccount }
        : acc.fieldId === 'sheba' && isSheba
          ? { ...acc, number: bankAccount }
          : acc
    ),
  };
}

export function normalizePerson(raw: Partial<MasterPersonnel> | MasterPersonnel): MasterPersonnel {
  const p: MasterPersonnel = {
    ...emptyMasterPerson(),
    ...raw,
    accounts:
      Array.isArray(raw.accounts) && raw.accounts.length > 0
        ? raw.accounts
        : emptyMasterPerson().accounts,
  };
  const fullName =
    p.fullName.trim() ||
    `${p.firstName} ${p.lastName}`.replace(/\s+/g, ' ').trim();
  const { firstName, lastName } = p.fullName.trim()
    ? splitFullName(p.fullName)
    : { firstName: p.firstName, lastName: p.lastName };
  return {
    ...p,
    firstName,
    lastName,
    fullName,
    nationalId: toEnglishDigits(p.nationalId).trim(),
    personnelCode: toEnglishDigits(p.personnelCode).trim(),
    mobileNumber: toEnglishDigits(p.mobileNumber).trim(),
    workPhone: toEnglishDigits(p.workPhone).trim(),
    accounts: p.accounts.map((acc) => ({
      fieldId: acc.fieldId,
      label:
        acc.label ||
        ACCOUNT_FIELDS.find((f) => f.id === acc.fieldId)?.label ||
        String(acc.fieldId),
      number: toEnglishDigits(acc.number ?? '').replace(/\s+/g, '').trim(),
      amounts: (acc.amounts ?? []).map((n) => (Number.isFinite(n) ? Math.round(n) : 0)),
    })),
  };
}

export function getAccountNumber(p: MasterPersonnel, fieldId: AccountFieldId): string {
  return p.accounts.find((a) => a.fieldId === fieldId)?.number ?? '';
}

export function getFieldValue(p: MasterPersonnel, fieldId: StudioFieldId): string {
  switch (fieldId) {
    case 'firstName':
      return p.firstName;
    case 'lastName':
      return p.lastName;
    case 'fullName':
      return p.fullName.trim() || `${p.firstName} ${p.lastName}`.trim();
    case 'nationalId':
    case 'personnelCode':
    case 'jobType':
    case 'jobTitle':
    case 'department':
    case 'workLocation':
    case 'employmentType':
    case 'bankName':
    case 'mobileNumber':
    case 'workPhone':
    case 'maritalStatus':
    case 'hireDate':
      return String(p[fieldId] ?? '');
    case 'childrenCount':
      return p.childrenCount ? String(p.childrenCount) : '';
    case 'isActive':
      return p.isActive ? 'فعال' : 'غیرفعال';
    default:
      return getAccountNumber(p, fieldId as AccountFieldId);
  }
}

/** Normalizes an account string for comparison (Persian digits, spaces, IR prefix). */
export function normalizeAccountKey(raw: string): string {
  return toEnglishDigits(raw ?? '')
    .replace(/[\s\-—–]/g, '')
    .toUpperCase()
    .trim();
}

/* ------------------------------------------------------------------ */
/* 3) Spreadsheet comparison engine                                    */
/* ------------------------------------------------------------------ */

export interface StudioRow {
  /** 1-based row number inside the uploaded file (including header). */
  rowNumber: number;
  cells: string[];
}

export interface StudioSheet {
  fileName: string;
  headers: string[];
  rows: StudioRow[];
}

export type DuplicateScope = 'across-files' | 'within-each' | 'all';

export type RowMatchStatus = 'both' | 'only-first' | 'only-second' | 'duplicate';

export interface ComparisonRow {
  key: string;
  status: RowMatchStatus;
  label: string;
  first?: StudioRow;
  second?: StudioRow;
  occurrencesFirst: number;
  occurrencesSecond: number;
  duplicateInFirst: boolean;
  duplicateInSecond: boolean;
  /** Extra source rows collapsed into this row (duplicates). */
  extraFirst: StudioRow[];
  extraSecond: StudioRow[];
}

export interface CompareOptions {
  /** Columns chosen in file 1. Their values are joined with « | » to build the key. */
  firstFields: ReadonlyArray<{ index: number; label: string }>;
  secondFields: ReadonlyArray<{ index: number; label: string }>;
  /** How to treat duplicates. */
  duplicateScope: DuplicateScope;
  /** Ignore empty keys. */
  ignoreEmpty?: boolean;
}

export interface CompareSummary {
  firstRows: number;
  secondRows: number;
  matched: number;
  onlyFirst: number;
  onlySecond: number;
  duplicatesFirst: number;
  duplicatesSecond: number;
}

export interface CompareResult {
  rows: ComparisonRow[];
  summary: CompareSummary;
  keyLabel: string;
}

function joinKey(values: ReadonlyArray<string>): string {
  return values
    .map((v) => toEnglishDigits(String(v ?? '')).replace(/\s+/g, ' ').trim())
    .join(' | ');
}

export function buildRowKey(row: StudioRow, fields: ReadonlyArray<{ index: number }>): string {
  return joinKey(fields.map((f) => row.cells[f.index] ?? ''));
}

export function compareSheets(
  first: StudioSheet,
  second: StudioSheet,
  options: CompareOptions
): CompareResult {
  const firstRows = first.rows.filter((row) => {
    const key = buildRowKey(row, options.firstFields);
    return !(options.ignoreEmpty && !key.replace(/\|/g, '').trim());
  });
  const secondRows = second.rows.filter((row) => {
    const key = buildRowKey(row, options.secondFields);
    return !(options.ignoreEmpty && !key.replace(/\|/g, '').trim());
  });

  const groupFirst = new Map<string, StudioRow[]>();
  for (const row of firstRows) {
    const key = buildRowKey(row, options.firstFields);
    if (!key.replace(/\|/g, '').trim()) continue;
    const list = groupFirst.get(key) ?? [];
    list.push(row);
    groupFirst.set(key, list);
  }
  const groupSecond = new Map<string, StudioRow[]>();
  for (const row of secondRows) {
    const key = buildRowKey(row, options.secondFields);
    if (!key.replace(/\|/g, '').trim()) continue;
    const list = groupSecond.get(key) ?? [];
    list.push(row);
    groupSecond.set(key, list);
  }

  const keys: string[] = [];
  const seen = new Set<string>();
  for (const key of groupFirst.keys()) {
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  for (const key of groupSecond.keys()) {
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }

  const rows: ComparisonRow[] = keys.map((key) => {
    const inFirst = groupFirst.get(key) ?? [];
    const inSecond = groupSecond.get(key) ?? [];
    const occurrencesFirst = inFirst.length;
    const occurrencesSecond = inSecond.length;
    const duplicateInFirst =
      options.duplicateScope === 'within-each' || options.duplicateScope === 'all'
        ? occurrencesFirst > 1
        : false;
    const duplicateInSecond =
      options.duplicateScope === 'within-each' || options.duplicateScope === 'all'
        ? occurrencesSecond > 1
        : false;
    let status: RowMatchStatus;
    if (inFirst.length > 0 && inSecond.length > 0) status = 'both';
    else if (inFirst.length > 0) status = 'only-first';
    else status = 'only-second';
    if (
      (options.duplicateScope === 'within-each' || options.duplicateScope === 'all') &&
      ((duplicateInFirst && inFirst.length > 1) || (duplicateInSecond && inSecond.length > 1))
    ) {
      status = 'duplicate';
    }
    return {
      key,
      status,
      label: key,
      first: inFirst[0],
      second: inSecond[0],
      occurrencesFirst,
      occurrencesSecond,
      duplicateInFirst,
      duplicateInSecond,
      extraFirst: inFirst.slice(1),
      extraSecond: inSecond.slice(1),
    };
  });

  const summary: CompareSummary = {
    firstRows: firstRows.length,
    secondRows: secondRows.length,
    matched: rows.filter((r) => r.occurrencesFirst > 0 && r.occurrencesSecond > 0).length,
    onlyFirst: rows.filter((r) => r.occurrencesFirst > 0 && r.occurrencesSecond === 0).length,
    onlySecond: rows.filter((r) => r.occurrencesFirst === 0 && r.occurrencesSecond > 0).length,
    duplicatesFirst: rows.filter((r) => r.occurrencesFirst > 1).length,
    duplicatesSecond: rows.filter((r) => r.occurrencesSecond > 1).length,
  };

  return {
    rows,
    summary,
    keyLabel: options.firstFields.map((f) => f.label).join(' + '),
  };
}

export interface DuplicateGroupRow {
  value: string;
  rows: StudioRow[];
}

export function findDuplicates(
  sheet: StudioSheet,
  field: { index: number; label: string },
  ignoreEmpty = true
): { groups: DuplicateGroupRow[]; duplicateRowCount: number; uniqueCount: number } {
  const groups = new Map<string, StudioRow[]>();
  for (const row of sheet.rows) {
    const value = toEnglishDigits(String(row.cells[field.index] ?? ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (ignoreEmpty && !value) continue;
    const list = groups.get(value) ?? [];
    list.push(row);
    groups.set(value, list);
  }
  const duplicateGroups = Array.from(groups.entries())
    .filter(([, rows]) => rows.length > 1)
    .map(([value, rows]) => ({ value, rows }))
    .sort((a, b) => b.rows.length - a.rows.length);
  return {
    groups: duplicateGroups,
    duplicateRowCount: duplicateGroups.reduce((sum, g) => sum + g.rows.length - 1, 0),
    uniqueCount: groups.size,
  };
}

export interface SplitColumnGroup {
  value: string;
  rows: StudioRow[];
}

/** Splits file rows into per-value groups (تفکیک بر اساس یک ستون). */
export function splitSheetByColumn(
  sheet: StudioSheet,
  field: { index: number; label: string },
  ignoreEmpty = true
): SplitColumnGroup[] {
  const groups = new Map<string, StudioRow[]>();
  for (const row of sheet.rows) {
    const value = toEnglishDigits(String(row.cells[field.index] ?? ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (ignoreEmpty && !value) continue;
    const key = value || 'بدون مقدار';
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return Array.from(groups.entries())
    .map(([value, rows]) => ({ value, rows }))
    .sort((a, b) => a.value.localeCompare(b.value, 'fa'));
}

/* ------------------------------------------------------------------ */
/* 4) Person ↔ payroll bridging (import/export back into the app)      */
/* ------------------------------------------------------------------ */

export function employeeFromMaster(
  person: MasterPersonnel,
  existing?: Employee
): Employee {
  const { firstName, lastName } = splitFullName(person.fullName || `${person.firstName} ${person.lastName}`);
  const primaryAccount =
    person.accounts.find((a) => a.fieldId === 'accountOther' && a.number)?.number ||
    person.accounts.find((a) => a.fieldId === 'sheba' && a.number)?.number ||
    person.accounts.find((a) => a.number)?.number ||
    existing?.bankAccount ||
    '';
  return {
    ...(existing ?? emptyEmployee()),
    id: existing?.id ?? `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    personnelCode: person.personnelCode || existing?.personnelCode || '',
    fullName: `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim() || person.nationalId,
    nationalId: person.nationalId || existing?.nationalId || '',
    department: person.department || person.jobType || existing?.department || '',
    jobTitle: person.jobTitle || person.jobType || existing?.jobTitle || '',
    workLocation: person.workLocation || existing?.workLocation || 'ستاد مرکزی',
    mobileNumber: person.mobileNumber || existing?.mobileNumber || '',
    workPhone: person.workPhone || existing?.workPhone || '',
    bankName: person.bankName || existing?.bankName || 'بانک ملی ایران',
    bankAccount: primaryAccount,
    hireDate: person.hireDate || existing?.hireDate || '',
    maritalStatus: person.maritalStatus.includes('متاهل') ? 'married' : existing?.maritalStatus ?? 'single',
    childrenCount: person.childrenCount || existing?.childrenCount || 0,
    isActive: person.isActive,
  };
}

function emptyEmployee(): Employee {
  return {
    personnelCode: '',
    fullName: '',
    nationalId: '',
    department: '',
    jobTitle: '',
    workLocation: 'ستاد مرکزی',
    mobileNumber: '',
    workPhone: '',
    employmentType: 'employed',
    bankName: 'بانک ملی ایران',
    bankAccount: '',
    hireDate: '',
    isActive: true,
    baseMonthlySalary: 0,
    maritalStatus: 'single',
    childrenCount: 0,
  } as unknown as Employee;
}

/** A generic personal account row used by the commission module. */
export interface PersonAccountRow {
  personId: string;
  fullName: string;
  nationalId: string;
  jobType: string;
  workLocation: string;
  accountLabel: string;
  accountNumber: string;
  amount: number;
}
