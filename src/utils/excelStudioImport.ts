import type { Employee, ManualSalaryPayment } from '../types/payroll';
import {
  EMPLOYMENT_UNIT_OPTIONS,
  toEnglishDigits,
} from './payroll';
import {
  ACCOUNT_FIELDS,
  STUDIO_FIELDS,
  STUDIO_HEADER_ALIASES,
  STUDIO_FIELD_BY_ID,
  type AccountFieldId,
  type MasterPersonnel,
  type StudioFieldId,
  type StudioRow,
  type StudioSheet,
  normalizeAccountKey,
  normalizePerson,
} from './excelStudioModel';

/* ------------------------------------------------------------------ */
/* Sheet parsing helpers                                               */
/* ------------------------------------------------------------------ */

/** Normalizes a header so Persian/Arabic variants and extra spaces still match. */
export function normalizeHeader(raw: string): string {
  return toEnglishDigits(raw ?? '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\u200c/g, ' ')
    .replace(/[ة]/g, 'ه')
    .replace(/[()\u0640]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function detectHeaderRowIndex(rows: ReadonlyArray<ReadonlyArray<string>>): number {
  const limit = Math.min(rows.length, 12);
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < limit; i += 1) {
    const cells = rows[i] ?? [];
    let score = 0;
    for (const cell of cells) {
      if (!cell) continue;
      const normalized = normalizeHeader(cell);
      if (!normalized) continue;
      const isKnownHeader = Object.values(STUDIO_HEADER_ALIASES).some((aliases) =>
        aliases.some((alias) => normalizeHeader(alias) === normalized)
      );
      if (isKnownHeader) score += 3;
      else if (/[a-zA-Z\u0600-\u06FF]/.test(normalized) && normalized.length <= 30) score += 1;
      if (/^-?\d+(\.\d+)?$/.test(normalized)) score -= 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export interface ParsedStudioFile {
  sheet: StudioSheet;
  headerRowIndex: number;
  /** Suggested mapping from studio fields to column indices. */
  mapping: Partial<Record<StudioFieldId, number>>;
}

function guessFieldForHeader(header: string): StudioFieldId | null {
  const normalized = normalizeHeader(header);
  if (!normalized) return null;
  // Exact alias match first, then loose containment (longest alias wins).
  let best: { id: StudioFieldId; score: number } | null = null;
  for (const field of STUDIO_FIELDS) {
    for (const alias of STUDIO_HEADER_ALIASES[field.id]) {
      const normalizedAlias = normalizeHeader(alias);
      if (!normalizedAlias) continue;
      let score = 0;
      if (normalized === normalizedAlias) score = 100 + normalizedAlias.length;
      else if (normalized.includes(normalizedAlias)) score = 40 + normalizedAlias.length;
      else if (normalizedAlias.includes(normalized)) score = 30 + normalized.length;
      if (score > 0 && (!best || score > best.score)) {
        best = { id: field.id, score };
      }
    }
  }
  return best?.id ?? null;
}

export function buildStudioSheet(
  fileName: string,
  rawRows: ReadonlyArray<ReadonlyArray<string>>,
  forcedHeaderRow?: number
): ParsedStudioFile {
  if (rawRows.length === 0) {
    return {
      sheet: { fileName, headers: [], rows: [] },
      headerRowIndex: 0,
      mapping: {},
    };
  }
  const detected = forcedHeaderRow ?? detectHeaderRowIndex(rawRows);
  const headerRowIndex = detected >= 0 ? detected : 0;
  const rawHeaders = rawRows[headerRowIndex].map((h) => (h ?? '').trim());
  const width = Math.max(
    rawHeaders.length,
    rawRows.slice(headerRowIndex + 1).reduce((m, r) => Math.max(m, r.length), 0)
  );
  const headers: string[] = [];
  for (let i = 0; i < width; i += 1) {
    headers.push(rawHeaders[i] || `ستون ${i + 1}`);
  }

  const rows: StudioRow[] = [];
  for (let r = headerRowIndex + 1; r < rawRows.length; r += 1) {
    const raw = rawRows[r] ?? [];
    const cells: string[] = [];
    for (let c = 0; c < width; c += 1) cells.push((raw[c] ?? '').trim());
    if (!cells.some((c) => c !== '')) continue;
    if (isTotalsRow(cells)) continue;
    rows.push({ rowNumber: r + 1, cells });
  }

  const mapping: Partial<Record<StudioFieldId, number>> = {};
  headers.forEach((header, idx) => {
    const field = guessFieldForHeader(header);
    if (field && mapping[field] === undefined) mapping[field] = idx;
  });

  return {
    sheet: { fileName, headers, rows },
    headerRowIndex,
    mapping,
  };
}

function isTotalsRow(cells: ReadonlyArray<string>): boolean {
  const first = normalizeHeader(cells.slice(0, 3).join(' '));
  return (
    first.startsWith('جمع') ||
    first.startsWith('مجموع') ||
    first.startsWith('total') ||
    first.startsWith('sum')
  );
}

/* ------------------------------------------------------------------ */
/* Master personnel import                                             */
/* ------------------------------------------------------------------ */

export interface MasterImportResult {
  persons: MasterPersonnel[];
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  warnings: string[];
}

function pick(cells: ReadonlyArray<string>, idx: number | undefined): string {
  if (idx === undefined || idx < 0) return '';
  return (cells[idx] ?? '').trim();
}

function parseBoolLike(raw: string, fallback = true): boolean {
  const normalized = normalizeHeader(raw);
  if (!normalized) return fallback;
  if (normalized.includes('غیر') || normalized === '0' || normalized.includes('no')) return false;
  if (normalized.includes('فعال') || normalized === '1' || normalized.includes('yes')) return true;
  return fallback;
}

/** Builds master personnel records from a parsed sheet using a header→field mapping. */
export function personsFromSheet(
  sheet: StudioSheet,
  mapping: Partial<Record<StudioFieldId, number>>
): MasterImportResult {
  const persons: MasterPersonnel[] = [];
  const warnings: string[] = [];
  let skipped = 0;

  for (const row of sheet.rows) {
    const firstName = pick(row.cells, mapping.firstName);
    const lastName = pick(row.cells, mapping.lastName);
    const fullNameRaw = pick(row.cells, mapping.fullName);
    const fullName =
      fullNameRaw || `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim();
    const nationalId = toEnglishDigits(pick(row.cells, mapping.nationalId)).replace(/\D/g, '');
    const personnelCode = toEnglishDigits(pick(row.cells, mapping.personnelCode)).trim();

    if (!fullName && !nationalId && !personnelCode) {
      skipped += 1;
      continue;
    }
    if (!fullName) {
      warnings.push(`ردیف ${row.rowNumber}: نام خالی است و ردیف نادیده گرفته شد.`);
      skipped += 1;
      continue;
    }

    const accounts = ACCOUNT_FIELDS.map((field) => ({
      fieldId: field.id as AccountFieldId,
      label: field.label,
      number: normalizeAccountKey(pick(row.cells, mapping[field.id])),
      amounts: [] as number[],
    }));

    persons.push(
      normalizePerson({
        id: `master-${nationalId || personnelCode || row.rowNumber}-${persons.length}`,
        firstName,
        lastName,
        fullName,
        nationalId,
        personnelCode,
        jobType: pick(row.cells, mapping.jobType),
        jobTitle: pick(row.cells, mapping.jobTitle),
        department: pick(row.cells, mapping.department),
        workLocation: pick(row.cells, mapping.workLocation),
        employmentType: pick(row.cells, mapping.employmentType),
        bankName: pick(row.cells, mapping.bankName),
        mobileNumber: toEnglishDigits(pick(row.cells, mapping.mobileNumber)),
        workPhone: toEnglishDigits(pick(row.cells, mapping.workPhone)),
        maritalStatus: pick(row.cells, mapping.maritalStatus),
        childrenCount: Number(toEnglishDigits(pick(row.cells, mapping.childrenCount)).replace(/\D/g, '')) || 0,
        hireDate: toEnglishDigits(pick(row.cells, mapping.hireDate)),
        isActive: parseBoolLike(pick(row.cells, mapping.isActive)),
        accounts,
      })
    );
  }

  return {
    persons,
    createdCount: persons.length,
    updatedCount: 0,
    skippedCount: skipped,
    warnings: warnings.slice(0, 12),
  };
}

/** Merges imported persons into an existing master list, matching by national ID / code / name. */
export function mergePersons(
  existing: ReadonlyArray<MasterPersonnel>,
  incoming: ReadonlyArray<MasterPersonnel>
): MasterImportResult {
  const result = [...existing];
  const indexByKey = new Map<string, number>();
  result.forEach((p, idx) => {
    if (p.nationalId) indexByKey.set(`n:${p.nationalId}`, idx);
    if (p.personnelCode) indexByKey.set(`c:${p.personnelCode}`, idx);
    const nameKey = `f:${normalizeHeader(p.fullName)}`;
    if (!indexByKey.has(nameKey)) indexByKey.set(nameKey, idx);
  });

  let created = 0;
  let updated = 0;
  const skipped = 0;
  const warnings: string[] = [];

  for (const person of incoming) {
    const keys = [
      person.nationalId ? `n:${person.nationalId}` : '',
      person.personnelCode ? `c:${person.personnelCode}` : '',
      `f:${normalizeHeader(person.fullName)}`,
    ].filter(Boolean);
    const hit = keys.map((k) => indexByKey.get(k)).find((v) => v !== undefined);
    if (hit === undefined) {
      result.push(person);
      const newIdx = result.length - 1;
      if (person.nationalId) indexByKey.set(`n:${person.nationalId}`, newIdx);
      if (person.personnelCode) indexByKey.set(`c:${person.personnelCode}`, newIdx);
      indexByKey.set(`f:${normalizeHeader(person.fullName)}`, newIdx);
      created += 1;
      continue;
    }
    const current = result[hit];
    const mergedAccounts = current.accounts.map((acc) => {
      const incomingAcc = person.accounts.find((a) => a.fieldId === acc.fieldId);
      return incomingAcc && incomingAcc.number
        ? { ...acc, number: incomingAcc.number }
        : acc;
    });
    const patch: Partial<MasterPersonnel> = {};
    const fields: Array<keyof MasterPersonnel> = [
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
      'maritalStatus',
      'childrenCount',
      'hireDate',
    ];
    for (const field of fields) {
      const value = person[field];
      if (value !== '' && value !== undefined && value !== 0 && value !== null) {
        (patch as Record<string, unknown>)[field] = value;
      }
    }
    result[hit] = normalizePerson({
      ...current,
      ...patch,
      fullName: person.fullName || current.fullName,
      accounts: mergedAccounts,
    });
    updated += 1;
  }

  if (created === 0 && updated === 0) {
    warnings.push('هیچ ردیف قابل استفاده‌ای در فایل پیدا نشد.');
  }

  return {
    persons: result,
    createdCount: created,
    updatedCount: updated,
    skippedCount: skipped,
    warnings,
  };
}

/** Imports master personnel from the payroll app's own employee list. */
export function personsFromEmployees(employees: ReadonlyArray<Employee>): MasterPersonnel[] {
  return employees.map((emp) => {
    const person = normalizePerson({
      id: `master-${emp.id}`,
      firstName: '',
      lastName: '',
      fullName: emp.fullName,
      nationalId: emp.nationalId,
      personnelCode: emp.personnelCode,
      jobType: emp.department || emp.jobTitle,
      jobTitle: emp.jobTitle,
      department: emp.department,
      workLocation: emp.workLocation,
      employmentType: emp.customContractTitle || emp.employmentType,
      bankName: emp.bankName,
      mobileNumber: emp.mobileNumber,
      workPhone: emp.workPhone,
      maritalStatus: emp.maritalStatus === 'married' ? 'متاهل' : 'مجرد',
      childrenCount: emp.childrenCount,
      hireDate: emp.hireDate,
      isActive: emp.isActive,
      accounts: ACCOUNT_FIELDS.map((f) => ({
        fieldId: f.id as AccountFieldId,
        label: f.label,
        number:
          f.id === 'accountOther'
            ? normalizeAccountKey(emp.bankAccount)
            : f.id === 'sheba' && /^IR/i.test(emp.bankAccount ?? '')
              ? normalizeAccountKey(emp.bankAccount)
              : '',
        amounts: [],
      })),
    });
    return { ...person, legacyEmployeeId: emp.id };
  });
}

export const STUDIO_FIELD_GROUPS: Array<{
  id: 'identity' | 'job' | 'bank' | 'contact' | 'other';
  label: string;
}> = [
  { id: 'identity', label: 'مشخصات هویتی' },
  { id: 'job', label: 'شغل و محل خدمت' },
  { id: 'bank', label: 'شماره حساب‌ها' },
  { id: 'contact', label: 'تماس' },
  { id: 'other', label: 'سایر مشخصات' },
];

export const FIELD_LABEL = (id: StudioFieldId) => STUDIO_FIELD_BY_ID[id]?.label ?? id;
export { EMPLOYMENT_UNIT_OPTIONS };
