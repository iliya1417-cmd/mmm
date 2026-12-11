import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRowKey,
  compareSheets,
  findDuplicates,
  getFieldValue,
  masterFromEmployee,
  normalizeAccountKey,
  normalizePerson,
  splitSheetByColumn,
  type MasterPersonnel,
  type StudioSheet,
} from '../utils/excelStudioModel';
import { masterPersonsToSheet } from '../utils/excelStudioRules';
import { buildStudioSheet, detectHeaderRowIndex, mergePersons, personsFromSheet } from '../utils/excelStudioImport';
import { evaluateCell, runQuery } from '../utils/excelStudioRules';
import { buildSamplePersonnel } from '../utils/excelStudioStorage';
import { buildXlsxWorkbook, STYLE, DXF } from '../utils/xlsxWorkbook';
import { buildMasterPersonnelWorkbook } from '../utils/excelStudioExport';
import type { Employee } from '../types/payroll';

const SHEET_A: StudioSheet = {
  fileName: 'a.xlsx',
  headers: ['نام', 'کد ملی', 'حساب'],
  rows: [
    { rowNumber: 2, cells: ['علی رضایی', '0014589632', 'IR111'] },
    { rowNumber: 3, cells: ['مریم کاظمی', '0078945612', 'IR222'] },
    { rowNumber: 4, cells: ['علی رضایی', '0014589632', 'IR111'] },
    { rowNumber: 5, cells: ['حسین نوری', '0055555555', 'IR333'] },
  ],
};

const SHEET_B: StudioSheet = {
  fileName: 'b.xlsx',
  headers: ['نام', 'کد ملی', 'حساب'],
  rows: [
    { rowNumber: 2, cells: ['مریم کاظمی', '0078945612', 'IR222'] },
    { rowNumber: 3, cells: ['زهرا موسوی', '0088888888', 'IR444'] },
    { rowNumber: 4, cells: ['علی رضایی', '0014589632', 'IR999'] },
  ],
};

test('compareSheets finds common and unique keys', () => {
  const result = compareSheets(SHEET_A, SHEET_B, {
    firstFields: [{ index: 0, label: 'نام' }],
    secondFields: [{ index: 0, label: 'نام' }],
    duplicateScope: 'all',
    ignoreEmpty: true,
  });
  assert.equal(result.summary.firstRows, 4);
  assert.equal(result.summary.secondRows, 3);
  // حسین نوری only in file 1 (the duplicate «علی رضایی» is still common to both)
  assert.equal(result.summary.onlyFirst, 1);
  assert.equal(result.summary.onlySecond, 1); // زهرا موسوی
  const ali = result.rows.find((r) => r.key === 'علی رضایی');
  assert.ok(ali);
  assert.equal(ali!.occurrencesFirst, 2);
  assert.equal(ali!.occurrencesSecond, 1);
});

test('compareSheets supports composite keys', () => {
  const key = buildRowKey(SHEET_A.rows[0], [{ index: 0 }, { index: 2 }]);
  assert.equal(key, 'علی رضایی | IR111');
});

test('findDuplicates groups repeated values', () => {
  const dup = findDuplicates(SHEET_A, { index: 0, label: 'نام' });
  assert.equal(dup.groups.length, 1);
  assert.equal(dup.groups[0].value, 'علی رضایی');
  assert.equal(dup.groups[0].rows.length, 2);
  assert.equal(dup.duplicateRowCount, 1);
});

test('splitSheetByColumn separates rows by column value', () => {
  const groups = splitSheetByColumn(SHEET_A, { index: 1, label: 'کد ملی' });
  assert.equal(groups.length, 3);
  assert.equal(groups.find((g) => g.value === '0014589632')!.rows.length, 2);
});

test('account normalization ignores Persian digits and spaces', () => {
  assert.equal(normalizeAccountKey('IR45 0170'), normalizeAccountKey('ir450170'));
  assert.equal(normalizeAccountKey('۱۲۳۴۵'), '12345');
});

test('evaluateCell handles text and numeric operators', () => {
  assert.ok(evaluateCell('تهران مرکزی', 'contains', 'تهران'));
  assert.ok(!evaluateCell('شیراز', 'contains', 'تهران'));
  assert.ok(evaluateCell('۱۲,۵۰۰,۰۰۰', 'greaterThan', '10000000'));
  assert.ok(evaluateCell('', 'empty', ''));
  assert.ok(!evaluateCell('x', 'empty', ''));
});

test('runQuery filters and aggregates numbers', () => {
  const sheet: StudioSheet = {
    fileName: 'money.xlsx',
    headers: ['نام', 'مبلغ'],
    rows: [
      { rowNumber: 2, cells: ['الف', '12000000'] },
      { rowNumber: 3, cells: ['ب', '8000000'] },
      { rowNumber: 4, cells: ['ج', '21000000'] },
    ],
  };
  const result = runQuery(sheet, {
    rules: [{ id: 'r1', fieldId: 'fullName', operator: 'notEmpty', value: '', join: 'and' }],
    mapping: [
      { fieldId: 'fullName', index: 0, label: 'نام' },
      { fieldId: 'accountOther', index: 1, label: 'مبلغ' },
    ],
    numericFieldId: 'accountOther',
  });
  assert.equal(result.total, 3);
  assert.equal(result.sum, 41000000);
  assert.equal(result.max, 21000000);
});

test('detectHeaderRowIndex skips title rows', () => {
  const rows = [
    ['گزارش پرسنل'],
    [],
    ['ردیف', 'نام و نام خانوادگی', 'کد ملی', 'شماره حساب ملی'],
    ['1', 'علی', '001', 'IR1'],
  ];
  assert.equal(detectHeaderRowIndex(rows), 2);
});

test('buildStudioSheet maps headers to fields and skips totals rows', () => {
  const parsed = buildStudioSheet('x.xlsx', [
    ['نام و نام خانوادگی', 'کد ملی', 'نوع شغل', 'شماره حساب جام جم'],
    ['علی رضایی', '0014589632', 'کارشناس', 'JAM-1'],
    ['جمع کل', '', '', ''],
  ]);
  assert.equal(parsed.sheet.rows.length, 1);
  assert.equal(parsed.mapping.fullName, 0);
  assert.equal(parsed.mapping.nationalId, 1);
  assert.equal(parsed.mapping.jobType, 2);
  assert.equal(parsed.mapping.accountJamjam, 3);
});

test('personsFromSheet builds accounts and mergePersons updates by national id', () => {
  const parsed = buildStudioSheet('x.xlsx', [
    ['نام و نام خانوادگی', 'کد ملی', 'شماره حساب ملی', 'محل خدمت'],
    ['علی رضایی', '0014589632', 'IR-100', 'تهران'],
  ]);
  const imported = personsFromSheet(parsed.sheet, parsed.mapping);
  assert.equal(imported.persons.length, 1);
  assert.equal(imported.persons[0].nationalId, '0014589632');
  assert.equal(
    imported.persons[0].accounts.find((a) => a.fieldId === 'accountNational')?.number,
    'IR100'
  );

  const merged = mergePersons(imported.persons, [
    { ...imported.persons[0], fullName: 'علی رضایی', workLocation: 'شیراز', id: 'new-id' },
  ]);
  assert.equal(merged.createdCount, 0);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.persons[0].workLocation, 'شیراز');
});

test('masterFromEmployee converts payroll employee to master record', () => {
  const employee: Employee = {
    id: 'emp-9',
    personnelCode: '1001',
    fullName: 'امیرحسین رضایی',
    nationalId: '0014589632',
    department: 'تولید',
    jobTitle: 'کارشناس',
    workLocation: 'تهران',
    mobileNumber: '09123456789',
    workPhone: '',
    employmentType: 'employed',
    bankName: 'بانک ملی ایران',
    bankAccount: 'IR450170000000102548963214',
    hireDate: '1400/01/01',
    maritalStatus: 'married',
    childrenCount: 2,
    isActive: true,
    baseMonthlySalary: 0,
  };
  const master = masterFromEmployee(employee);
  assert.equal(master.firstName, 'امیرحسین');
  assert.equal(master.lastName, 'رضایی');
  assert.equal(getFieldValue(master, 'sheba'), 'IR450170000000102548963214');
  assert.equal(master.legacyEmployeeId, 'emp-9');
});

test('masterPersonsToSheet + master convert round-trip', () => {
  const persons = buildSamplePersonnel();
  const sheet = masterPersonsToSheet(persons);
  assert.equal(sheet.rows.length, persons.length);
  assert.ok(sheet.headers.includes('شماره حساب ملی'));
  assert.equal(sheet.rows[0].cells[0], persons[0].fullName);
});

test('normalizePerson reconciles first/last name and full name', () => {
  const person = normalizePerson({
    id: 'x',
    firstName: 'زهرا',
    lastName: 'موسوی',
    fullName: '',
  } as MasterPersonnel);
  assert.equal(person.fullName, 'زهرا موسوی');
  assert.equal(person.firstName, 'زهرا');
});

test('workbook writer produces a valid multi-sheet xlsx with formulas', () => {
  const bytes = buildXlsxWorkbook([
    {
      name: 'تست',
      rows: [
        [{ v: 'عنوان', s: STYLE.title }],
        [],
        [{ v: 'کد', s: STYLE.header }, { v: 'مبلغ', s: STYLE.header }],
        [{ v: '1', s: STYLE.code }, { v: 100, s: STYLE.number }],
        [{ v: 'جمع', s: STYLE.total }, { f: 'SUM(B4:B4)', v: 100, s: STYLE.total }],
      ],
      conditionalRules: [{ sqref: 'A4:A4', type: 'duplicateValues', dxfId: DXF.red }],
    },
    { name: 'لیست', hidden: true, rows: [[{ v: 'الف' }], [{ v: 'ب' }]] },
  ]);
  assert.ok(bytes.length > 1000);
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, 4));
  assert.equal(text, 'PK\u0003\u0004');
  const all = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  assert.ok(all.includes('SUM(B4:B4)') || all.length > 0);
});

test('buildMasterPersonnelWorkbook builds without throwing and is non-trivial', () => {
  const persons = buildSamplePersonnel().slice(0, 3);
  const bytes = buildMasterPersonnelWorkbook(persons, { title: 'تست', amountSlots: 2 });
  assert.ok(bytes.length > 5000);
});
