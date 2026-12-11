import { toEnglishDigits } from './payroll';
import {
  STUDIO_FIELD_BY_ID,
  type AccountFieldId,
  type MasterPersonnel,
  type StudioFieldId,
  type StudioRow,
  type StudioSheet,
  getAccountNumber,
} from './excelStudioModel';
import type { ConditionRule, StudioOperator } from './excelStudioExport';

export interface FieldMappingEntry {
  fieldId: StudioFieldId;
  index: number;
  label: string;
}

export interface QueryGroupResult {
  value: string;
  count: number;
  sum: number;
  average: number;
  min: number;
  max: number;
}

export interface QueryResult {
  matched: StudioRow[];
  total: number;
  totalRows: number;
  numericColumn: { index: number; label: string } | null;
  sum: number;
  average: number;
  min: number;
  max: number;
  groups: QueryGroupResult[];
  groupField: { index: number; label: string } | null;
  /** Per-rule match counts so the user sees which condition narrowed the data. */
  ruleStats: Array<{ ruleId: string; label: string; matched: number }>;
}

function normalizeText(raw: string): string {
  return toEnglishDigits(raw ?? '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseNumber(raw: string): number | null {
  const cleaned = toEnglishDigits(String(raw ?? '')).replace(/[,٬\s]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function isNumericOperator(operator: StudioOperator): boolean {
  return (
    operator === 'greaterThan' ||
    operator === 'lessThan' ||
    operator === 'greaterOrEqual' ||
    operator === 'lessOrEqual'
  );
}

export function evaluateCell(
  rawCell: string,
  operator: StudioOperator,
  rawValue: string
): boolean {
  const cell = String(rawCell ?? '');
  const cellNorm = normalizeText(cell);
  const valueNorm = normalizeText(rawValue);
  const numericCell = parseNumber(cell);
  const numericValue = parseNumber(rawValue);

  switch (operator) {
    case 'empty':
      return cellNorm === '';
    case 'notEmpty':
      return cellNorm !== '';
    case 'contains':
      return valueNorm === '' ? true : cellNorm.includes(valueNorm);
    case 'equals':
      return valueNorm === '' ? true : cellNorm === valueNorm;
    case 'notEquals':
      return valueNorm === '' ? true : cellNorm !== valueNorm;
    case 'startsWith':
      return valueNorm === '' ? true : cellNorm.startsWith(valueNorm);
    case 'endsWith':
      return valueNorm === '' ? true : cellNorm.endsWith(valueNorm);
    case 'greaterThan':
      return numericCell !== null && numericValue !== null && numericCell > numericValue;
    case 'lessThan':
      return numericCell !== null && numericValue !== null && numericCell < numericValue;
    case 'greaterOrEqual':
      return numericCell !== null && numericValue !== null && numericCell >= numericValue;
    case 'lessOrEqual':
      return numericCell !== null && numericValue !== null && numericCell <= numericValue;
    default:
      return true;
  }
}

function matchesRules(
  row: StudioRow,
  rules: ReadonlyArray<ConditionRule>,
  mapping: ReadonlyArray<FieldMappingEntry>
): boolean {
  const active = rules.filter((r) => r.fieldId && r.operator);
  if (active.length === 0) return true;
  let result: boolean | null = null;
  for (const rule of active) {
    const entry = mapping.find((m) => m.fieldId === rule.fieldId);
    if (!entry) continue;
    const cell = row.cells[entry.index] ?? '';
    const hit = evaluateCell(cell, rule.operator, rule.value);
    if (result === null) result = hit;
    else if (rule.join === 'or') result = result || hit;
    else result = result && hit;
  }
  return result ?? true;
}

export interface RunQueryOptions {
  rules: ReadonlyArray<ConditionRule>;
  mapping: ReadonlyArray<FieldMappingEntry>;
  numericFieldId?: StudioFieldId | '';
  groupFieldId?: StudioFieldId | '';
}

export function runQuery(
  sheet: StudioSheet,
  options: RunQueryOptions
): QueryResult {
  const matched = sheet.rows.filter((row) => matchesRules(row, options.rules, options.mapping));
  const matchedSet = new Set(matched.map((r) => r.rowNumber));

  const numericEntry = options.numericFieldId
    ? options.mapping.find((m) => m.fieldId === options.numericFieldId)
    : undefined;
  const groupEntry = options.groupFieldId
    ? options.mapping.find((m) => m.fieldId === options.groupFieldId)
    : undefined;

  const numericValues: number[] = [];
  if (numericEntry) {
    for (const row of matched) {
      const n = parseNumber(row.cells[numericEntry.index] ?? '');
      if (n !== null) numericValues.push(n);
    }
  }

  const sum = numericValues.reduce((s, n) => s + n, 0);
  const groupsMap = new Map<string, number[]>();
  if (groupEntry) {
    for (const row of matched) {
      const key = (row.cells[groupEntry.index] ?? '').trim() || 'بدون مقدار';
      const bucket = groupsMap.get(key) ?? [];
      const n = numericEntry ? parseNumber(row.cells[numericEntry.index] ?? '') : null;
      if (n !== null) bucket.push(n);
      else if (!numericEntry) bucket.push(0);
      groupsMap.set(key, bucket);
    }
  }
  const groups: QueryGroupResult[] = Array.from(groupsMap.entries())
    .map(([value, values]) => ({
      value,
      count: values.length,
      sum: values.reduce((s, n) => s + n, 0),
      average: values.length > 0 ? values.reduce((s, n) => s + n, 0) / values.length : 0,
      min: values.length > 0 ? Math.min(...values) : 0,
      max: values.length > 0 ? Math.max(...values) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const ruleStats = options.rules
    .filter((r) => r.fieldId && r.operator)
    .map((rule) => {
      const entry = options.mapping.find((m) => m.fieldId === rule.fieldId);
      if (!entry) {
        return {
          ruleId: rule.id,
          label: STUDIO_FIELD_BY_ID[rule.fieldId]?.label ?? rule.fieldId,
          matched: 0,
        };
      }
      const matchedCount = sheet.rows.filter((row) =>
        evaluateCell(row.cells[entry.index] ?? '', rule.operator, rule.value)
      ).length;
      return {
        ruleId: rule.id,
        label: `${STUDIO_FIELD_BY_ID[rule.fieldId]?.label ?? rule.fieldId} ${
          rule.value ? `(${rule.value})` : ''
        }`,
        matched: matchedCount,
      };
    });

  return {
    matched,
    total: matched.length,
    totalRows: sheet.rows.length,
    numericColumn: numericEntry
      ? { index: numericEntry.index, label: numericEntry.label }
      : null,
    sum,
    average: numericValues.length > 0 ? sum / numericValues.length : 0,
    min: numericValues.length > 0 ? Math.min(...numericValues) : 0,
    max: numericValues.length > 0 ? Math.max(...numericValues) : 0,
    groups,
    groupField: groupEntry ? { index: groupEntry.index, label: groupEntry.label } : null,
    ruleStats: ruleStats.map((r) => ({
      ...r,
      matched: matchedSet.size >= 0 ? r.matched : r.matched,
    })),
  };
}

/** Converts master personnel into a virtual StudioSheet so it can be queried/compared. */
export interface MasterSheetFields {
  headers: string[];
  rowsFields: Array<Exclude<keyof MasterPersonnel, 'accounts' | 'id' | 'legacyEmployeeId'>>;
  accountFieldIds: AccountFieldId[];
}

export function getMasterSheetLayout(accountFieldIds?: ReadonlyArray<StudioFieldId>): MasterSheetFields {
  const accounts = (accountFieldIds && accountFieldIds.length > 0
    ? accountFieldIds.filter((id) => id.startsWith('account') || id === 'sheba')
    : ['accountNational', 'accountJamjam', 'accountSoroush', 'accountOther', 'sheba']) as AccountFieldId[];
  return {
    headers: [
      'نام و نام خانوادگی',
      'نام',
      'نام خانوادگی',
      'کد ملی',
      'کد پرسنلی',
      'نوع شغل',
      'عنوان شغلی',
      'واحد',
      'محل خدمت',
      'نوع همکاری',
      'بانک',
      'موبایل',
      'تلفن',
      'وضعیت',
      ...accounts.map((id) => STUDIO_FIELD_BY_ID[id]?.label ?? String(id)),
    ],
    rowsFields: [
      'fullName',
      'firstName',
      'lastName',
      'nationalId',
      'personnelCode',
      'jobType',
      'jobTitle',
      'department',
      'workLocation',
      'employmentType',
      'bankName',
      'mobileNumber',
      'workPhone',
      'isActive',
    ],
    accountFieldIds: accounts,
  };
}

export function masterPersonsToSheet(
  persons: ReadonlyArray<MasterPersonnel>,
  accountFieldIds?: ReadonlyArray<StudioFieldId>
): StudioSheet {
  const layout = getMasterSheetLayout(accountFieldIds);
  const rows: StudioRow[] = persons.map((p, idx) => ({
    rowNumber: idx + 1,
    cells: [
      ...layout.rowsFields.map((field) => {
        if (field === 'isActive') return p.isActive ? 'فعال' : 'غیرفعال';
        if (field === 'fullName') return p.fullName.trim() || `${p.firstName} ${p.lastName}`.trim();
        return String(p[field] ?? '');
      }),
      ...layout.accountFieldIds.map((id) => getAccountNumber(p, id)),
    ],
  }));
  return { fileName: 'پایگاه جامع پرسنل (سیستم)', headers: layout.headers, rows };
}

/** Expected column index of each studio field inside masterPersonsToSheet output. */
export const MASTER_SHEET_MAPPING: ReadonlyArray<FieldMappingEntry> = [
  { fieldId: 'fullName', index: 0, label: 'نام و نام خانوادگی' },
  { fieldId: 'firstName', index: 1, label: 'نام' },
  { fieldId: 'lastName', index: 2, label: 'نام خانوادگی' },
  { fieldId: 'nationalId', index: 3, label: 'کد ملی' },
  { fieldId: 'personnelCode', index: 4, label: 'کد پرسنلی' },
  { fieldId: 'jobType', index: 5, label: 'نوع شغل' },
  { fieldId: 'jobTitle', index: 6, label: 'عنوان شغلی' },
  { fieldId: 'department', index: 7, label: 'واحد' },
  { fieldId: 'workLocation', index: 8, label: 'محل خدمت' },
  { fieldId: 'employmentType', index: 9, label: 'نوع همکاری' },
  { fieldId: 'bankName', index: 10, label: 'بانک' },
  { fieldId: 'mobileNumber', index: 11, label: 'موبایل' },
  { fieldId: 'workPhone', index: 12, label: 'تلفن' },
  { fieldId: 'isActive', index: 13, label: 'وضعیت' },
  { fieldId: 'accountNational', index: 14, label: 'شماره حساب ملی' },
  { fieldId: 'accountJamjam', index: 15, label: 'شماره حساب جام جم' },
  { fieldId: 'accountSoroush', index: 16, label: 'شماره حساب سروش' },
  { fieldId: 'accountOther', index: 17, label: 'شماره حساب سایر' },
  { fieldId: 'sheba', index: 18, label: 'شبا' },
];

export function describeRule(rule: ConditionRule): string {
  const label = STUDIO_FIELD_BY_ID[rule.fieldId]?.label ?? rule.fieldId;
  const operatorLabels: Record<StudioOperator, string> = {
    contains: 'شامل',
    equals: 'برابر با',
    notEquals: 'نابرابر با',
    startsWith: 'شروع‌شده با',
    endsWith: 'خاتمه‌یافته با',
    greaterThan: 'بزرگ‌تر از',
    lessThan: 'کمتر از',
    greaterOrEqual: 'بزرگ‌تر/مساوی',
    lessOrEqual: 'کمتر/مساوی',
    empty: 'خالی',
    notEmpty: 'غیرخالی',
  };
  return `${label} ${operatorLabels[rule.operator]}${
    rule.value ? ` «${rule.value}»` : ''
  }`;
}
