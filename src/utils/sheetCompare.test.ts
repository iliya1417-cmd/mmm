import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accountKey,
  buildDuplicateKeySet,
  buildRecords,
  compareTwoSheets,
  digitsKey,
  evaluateConditionGroup,
  fieldForHeader,
  findDuplicates,
  mapColumns,
  nameKey,
  normalizeText,
  parseNaturalCondition,
  resolveFieldFromText,
  type ConditionGroup,
  type RecordRow,
} from './sheetCompare';

// ---------------------------------------------------------------------------
// نمونهٔ دو «فایل اکسل» با سرستون فارسی و انگلیسی
// ---------------------------------------------------------------------------

const HEADER_A = ['ردیف', 'نام و نام خانوادگی', 'کد ملی', 'محل خدمت', 'شماره حساب ملی', 'شماره حساب جام‌جم', 'مبلغ'];
const ROWS_A = [
  ['1', 'امیرحسین رضایی', '0014589632', 'تهران', 'IR450170000000102548963214', 'IR000170000000102548960001', '28000000'],
  ['2', 'مریم کاظمی', '0078945612', 'کرج', 'IR120120000000458712369852', 'IR000120000000458712360001', '18500000'],
  ['3', 'امیرحسین رضایی', '0014589632', 'تهران', 'IR450170000000102548963214', '', '28000000'],
  ['4', 'سعید محمدی', '1234567890', 'شیراز', 'IR880190000000332145698741', '', '22000000'],
];

const HEADER_B = ['name', 'national_id', 'account', 'city', 'salary'];
const ROWS_B = [
  ['مریم کاظمی', '0078945612', 'IR120120000000458712369852', 'کرج', '19000000'],
  ['علی احمدی', '5551234567', 'IR990000000000111222333444', 'تهران', '15000000'],
  ['امیرحسین رضایی', '0014589632', 'IR450170000000102548963214', 'تهران', '28500000'],
];

function buildSide(header: string[], rows: string[][], name: string): RecordRow[] {
  const parsed = mapColumns(header, header.length, name, 0);
  return buildRecords(parsed, rows);
}

const recordsA = buildSide(HEADER_A, ROWS_A, 'A');
const recordsB = buildSide(HEADER_B, ROWS_B, 'B');

// ---------------------------------------------------------------------------
// تست‌ها
// ---------------------------------------------------------------------------

test('نرمال‌سازی متن: ی/ک عربی، نیم‌فاصله، ارقام فارسی و جداکننده‌ها', () => {
  assert.equal(normalizeText('نام‌خانوادگی'), 'نام خانوادگی');
  assert.equal(normalizeText('علي كريمي'), 'علی کریمی');
  assert.equal(normalizeText('NATIONAL_ID'), 'national id');
  assert.equal(nameKey('امیرحسین رضایی'), nameKey('امیر حسین  رضائی'.replace('ئ', 'ی')));
  assert.equal(digitsKey('۰۰۱۴۵۸۹۶۳۲'), '0014589632');
  assert.equal(accountKey('IR45-0170-0000'), 'IR4501700000');
});

test('تشخیص سرستون فارسی و انگلیسی', () => {
  assert.equal(fieldForHeader('نام و نام خانوادگی'), 'fullName');
  assert.equal(fieldForHeader('کد ملی'), 'nationalId');
  assert.equal(fieldForHeader('شماره حساب ملی'), 'accountNational');
  assert.equal(fieldForHeader('شماره حساب جام جم'), 'accountJamjam');
  assert.equal(fieldForHeader('محل خدمت'), 'workLocation');
  assert.equal(fieldForHeader('name'), 'fullName');
  assert.equal(fieldForHeader('national_id'), 'nationalId');
  assert.equal(fieldForHeader('account'), 'bankAccount');
  assert.equal(fieldForHeader('city'), 'workLocation');
  assert.equal(fieldForHeader('salary'), 'amount');
  assert.equal(fieldForHeader('ستون ناشناختهٔ من'), 'unknown');
});

test('ترکیب نام و نام خانوادگی جدا از هم', () => {
  const parsed = mapColumns(['نام', 'نام خانوادگی', 'کد ملی'], 3, 'S', 0);
  const rows = buildRecords(parsed, [['حسن', 'قاسمی', '1234567890']]);
  assert.equal(rows[0].values.fullName, 'حسن قاسمی');
});

test('مقایسهٔ دو فایل بر اساس کد ملی', () => {
  const result = compareTwoSheets(recordsA, recordsB, 'nationalId');
  const onlyA = result.onlyInA.map((r) => r.values.fullName).sort();
  const onlyB = result.onlyInB.map((r) => r.values.fullName).sort();
  // رضایی در فایل اول دو بار تکرار شده؛ یکی از آن‌ها از نظر مقایسه «اضافه» است
  assert.deepEqual(onlyA.sort(), ['امیرحسین رضایی', 'سعید محمدی'].sort());
  assert.deepEqual(onlyB, ['علی احمدی']);
  // هر ردیف فایل دوم فقط یک بار جفت می‌شود
  assert.equal(result.inBoth.length, 2);
});

test('مقایسهٔ دو فایل بر اساس شماره حساب', () => {
  const result = compareTwoSheets(recordsA, recordsB, 'bankAccount');
  // حساب رضایی در هر دو وجود دارد
  assert.ok(result.inBoth.some(({ a }) => a.values.fullName === 'امیرحسین رضایی'));
  // حساب محمدی فقط در A
  assert.ok(result.onlyInA.some((r) => r.values.fullName === 'سعید محمدی'));
});

test('پیدا کردن نام‌های تکراری', () => {
  const groups = findDuplicates(recordsA, 'fullName');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].displayValue, 'امیرحسین رضایی');
  assert.equal(groups[0].count, 2);
});

test('پیدا کردن شماره حساب‌های تکراری', () => {
  const groups = findDuplicates(recordsA, 'accountNational');
  // حساب ملی رضایی در دو ردیف یکسان است
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
});

test('نام‌های یکسان با فاصلهٔ متفاوت هم تکراری شناسایی می‌شوند', () => {
  const parsed = mapColumns(['نام و نام خانوادگی', 'کد ملی'], 2, 'S', 0);
  const rows = buildRecords(parsed, [
    ['علی رضایی', '1111111111'],
    ['علی  رضایی ', '2222222222'],
  ]);
  const groups = findDuplicates(rows, 'fullName');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
});

test('موتور شرط: بزرگ‌تر از و شامل با منطق «و»', () => {
  const group: ConditionGroup = {
    logic: 'and',
    conditions: [
      { id: 'a', field: 'amount', operator: 'greaterThan', value: '20000000', value2: '' },
      { id: 'b', field: 'workLocation', operator: 'contains', value: 'تهران', value2: '' },
    ],
  };
  const matched = recordsA.filter((r) => evaluateConditionGroup(group, r));
  assert.deepEqual(matched.map((m) => m.values.fullName), ['امیرحسین رضایی', 'امیرحسین رضایی']);
});

test('موتور شرط: فهرست مقادیر (inList)', () => {
  const group: ConditionGroup = {
    logic: 'and',
    conditions: [
      { id: 'a', field: 'workLocation', operator: 'inList', value: 'کرج، شیراز', value2: '' },
    ],
  };
  const matched = recordsA.filter((r) => evaluateConditionGroup(group, r));
  assert.deepEqual(matched.map((m) => m.values.fullName).sort(), ['سعید محمدی', 'مریم کاظمی']);
});

test('موتور شرط: تکراری بودن نام', () => {
  const ctx = { duplicateKeysByField: { fullName: buildDuplicateKeySet(recordsA, 'fullName') } };
  const group: ConditionGroup = {
    logic: 'and',
    conditions: [{ id: 'a', field: 'fullName', operator: 'isDuplicate', value: '', value2: '' }],
  };
  const matched = recordsA.filter((r) => evaluateConditionGroup(group, r, ctx));
  assert.equal(matched.length, 2);
  assert.ok(matched.every((m) => m.values.fullName === 'امیرحسین رضایی'));
});

test('موتور شرط: منطق «یا»', () => {
  const group: ConditionGroup = {
    logic: 'or',
    conditions: [
      { id: 'a', field: 'workLocation', operator: 'equals', value: 'کرج', value2: '' },
      { id: 'b', field: 'workLocation', operator: 'equals', value: 'شیراز', value2: '' },
    ],
  };
  const matched = recordsA.filter((r) => evaluateConditionGroup(group, r));
  assert.equal(matched.length, 2);
});

test('موتور شرط: بازهٔ عددی بین', () => {
  const group: ConditionGroup = {
    logic: 'and',
    conditions: [
      { id: 'a', field: 'amount', operator: 'between', value: '19000000', value2: '23000000' },
    ],
  };
  const matched = recordsA.filter((r) => evaluateConditionGroup(group, r));
  assert.deepEqual(matched.map((m) => m.values.fullName), ['سعید محمدی']);
});

test('پارس شرط سادهٔ کاربر در کادر متنی', () => {
  const { group, unparsed } = parseNaturalCondition('حقوق > 20000000 و محل خدمت شامل تهران');
  assert.equal(unparsed.length, 0);
  assert.equal(group.logic, 'and');
  assert.equal(group.conditions.length, 2);
  assert.equal(group.conditions[0].field, 'amount');
  assert.equal(group.conditions[0].operator, 'greaterThan');
  assert.equal(group.conditions[1].operator, 'contains');
});

test('پارس شرط تکراری بودن', () => {
  const { group } = parseNaturalCondition('کد ملی تکراری');
  assert.equal(group.conditions.length, 1);
  assert.equal(group.conditions[0].field, 'nationalId');
  assert.equal(group.conditions[0].operator, 'isDuplicate');
});

test('تشخیص فیلد از متن فارسی', () => {
  assert.equal(resolveFieldFromText('کد ملی'), 'nationalId');
  assert.equal(resolveFieldFromText('محل خدمت'), 'workLocation');
  assert.equal(resolveFieldFromText('شماره حساب'), 'bankAccount');
  assert.equal(resolveFieldFromText('جام جم'), 'accountJamjam');
  assert.equal(resolveFieldFromText('حقوق'), 'amount');
});

test('شماره سطرهای گزارش به شماره سطر اصلی اکسل اشاره می‌کند', () => {
  // سطر اول سرستون است، پس اولین رکورد = سطر ۲
  assert.equal(recordsA[0].sourceRow, 2);
  assert.equal(recordsA[3].sourceRow, 5);
});

test('پارس شرط با نوشتارهای مختلف «بزرگ‌تر از»', () => {
  for (const variant of ['حقوق بزرگ‌تر از 100', 'حقوق بزرگتر از 100', 'حقوق > 100']) {
    const { group } = parseNaturalCondition(variant);
    assert.equal(group.conditions.length, 1, variant);
    assert.equal(group.conditions[0].field, 'amount', variant);
    assert.equal(group.conditions[0].operator, 'greaterThan', variant);
  }
});

test('تشخیص سرستون وقتی بالای جدول عنوان وجود دارد', async () => {
  const { detectHeaderRow } = await import('./fullXlsx');
  const matrix = [
    ['گزارش پرسنل شرکت - مرداد ۱۴۰۵', '', '', ''],
    ['ردیف', 'نام و نام خانوادگی', 'کد ملی', 'حقوق'],
    ['1', 'علی رضایی', '0014589632', '28000000'],
    ['2', 'مریم کاظمی', '0078945612', '18500000'],
  ];
  assert.equal(detectHeaderRow(matrix), 1);
});

test('شماره حساب‌های تکراری در هر سه نوع حساب پیدا می‌شوند', () => {
  const parsed = mapColumns(
    ['نام', 'شماره حساب ملی', 'شماره حساب جام جم'],
    3,
    'S',
    0
  );
  const rows = buildRecords(parsed, [
    ['علی', '111', '999'],
    ['رضا', '222', '999'],
    ['حسن', '111', '888'],
  ]);
  const groups = findDuplicates(rows, 'bankAccount');
  // 111 در دو ردیف + 999 در دو ردیف
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((g) => g.key).sort(), ['111', '999']);
});
