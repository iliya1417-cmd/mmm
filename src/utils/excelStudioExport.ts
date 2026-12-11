import {
  STYLE,
  DXF,
  buildXlsxWorkbook,
  cellRef,
  colLetter,
  quoteSheetName,
  sanitizeSheetName,
  type CellSpec,
  type RowSpec,
  type WorksheetSpec,
} from './xlsxWorkbook';
import {
  ACCOUNT_FIELDS,
  STUDIO_FIELDS,
  type ComparisonRow,
  type CompareResult,
  type DuplicateGroupRow,
  type MasterPersonnel,
  type SplitColumnGroup,
  type StudioFieldId,
  type StudioRow,
  type StudioSheet,
  getAccountNumber,
  getFieldValue,
} from './excelStudioModel';

export interface ExportMeta {
  title: string;
  subtitle?: string;
  generatedAt?: string;
}

function todayJalaliLike(): string {
  try {
    const parts = new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date());
    return parts;
  } catch {
    return new Date().toISOString();
  }
}

/* ------------------------------------------------------------------ */
/* Generic table sheet with title rows                                 */
/* ------------------------------------------------------------------ */

interface TableSheetOptions {
  name: string;
  title: string;
  subtitle?: string;
  headers: ReadonlyArray<string>;
  widths?: ReadonlyArray<number>;
  /** Data rows; formulas receive the 1-based excel row number. */
  rows: ReadonlyArray<RowSpec>;
  totalsRow?: RowSpec | null;
  freezeRow: number;
  autoFilter?: string;
  merges?: string[];
  conditionalRules?: WorksheetSpec['conditionalRules'];
  validations?: WorksheetSpec['validations'];
  tabColor?: string;
  hidden?: boolean;
  rowHeights?: Record<number, number>;
}

function tableSheet(opts: TableSheetOptions): WorksheetSpec {
  const titleRow: RowSpec = [{ v: opts.title, s: STYLE.title }];
  while (titleRow.length < Math.max(opts.headers.length, 2)) titleRow.push({ v: '', s: STYLE.title });
  const rows: RowSpec[] = [titleRow];
  if (opts.subtitle) {
    const sub: RowSpec = [{ v: opts.subtitle, s: STYLE.subtitle }];
    while (sub.length < Math.max(opts.headers.length, 2)) sub.push({ v: '', s: STYLE.subtitle });
    rows.push(sub);
    rows.push([]);
  } else {
    rows.push([]);
  }
  const headerRowIndex = rows.length; // 0-based
  rows.push(opts.headers.map((h) => ({ v: h, s: STYLE.header })));
  const firstDataRow = headerRowIndex + 2; // 1-based excel row of first data row
  rows.push(...opts.rows);
  const lastDataRow = firstDataRow + opts.rows.length - 1;
  if (opts.totalsRow) rows.push(opts.totalsRow);

  const merges = opts.merges ?? [];
  const titleCols = Math.max(opts.headers.length, 2);
  if (!merges.some((m) => m.startsWith('A1'))) {
    merges.push(`A1:${colLetter(titleCols - 1)}1`);
  }
  if (opts.subtitle) {
    merges.push(`A2:${colLetter(titleCols - 1)}2`);
  }

  return {
    name: sanitizeSheetName(opts.name),
    rows,
    colWidths: opts.widths ? [...opts.widths] : opts.headers.map(() => 16),
    freeze: { row: opts.freezeRow ?? headerRowIndex + 1 },
    autoFilter:
      opts.autoFilter ??
      (opts.rows.length > 0
        ? `A${headerRowIndex + 1}:${colLetter(opts.headers.length - 1)}${lastDataRow}`
        : undefined),
    merges,
    tabColor: opts.tabColor,
    hidden: opts.hidden,
    conditionalRules: opts.conditionalRules,
    validations: opts.validations,
    rowHeights: opts.rowHeights,
  };
}

/* ------------------------------------------------------------------ */
/* 1) Master personnel workbook                                        */
/* ------------------------------------------------------------------ */

export interface MasterExportOptions extends ExportMeta {
  /** How many «مبلغ / تنخواه» columns to reserve per account in the accounts sheet. */
  amountSlots?: number;
}

export function buildMasterPersonnelWorkbook(
  persons: ReadonlyArray<MasterPersonnel>,
  options: MasterExportOptions
): Uint8Array {
  const list = persons.map((p) => p);
  const n = list.length;
  const amountSlots = Math.max(1, Math.min(12, options.amountSlots ?? 3));
  const generatedAt = options.generatedAt ?? todayJalaliLike();

  // ---- Sheet 1: guide -------------------------------------------------
  const guide: WorksheetSpec = {
    name: 'راهنما',
    rows: [
      [{ v: options.title, s: STYLE.title }],
      [],
      [{ v: 'این فایل به‌صورت کامل با فرمول‌های زنده اکسل ساخته شده است؛ با تغییر نام، کد ملی، شماره حساب یا مبلغ‌ها، همه گزارش‌ها و پرچم‌های تکراری خودکار به‌روزرسانی می‌شوند.', s: STYLE.note }],
      [],
      [{ v: 'کاربرگ', s: STYLE.header }, { v: 'کاربرد و فرمول‌های کلیدی', s: STYLE.header }],
      [{ v: 'پرسنل', s: STYLE.label }, { v: 'پرونده کامل هر پرسنل: نام، نام خانوادگی، کد ملی، نوع شغل، سمت، محل خدمت، هر شماره حساب و شبا. ستون «کد ملی تکراری» با COUNTIF و ستون «ترکیب حساب‌ها» با شمارش تکراری‌ها محاسبه می‌شود. شماره حساب‌های تکراری با Formatting شرطی Duplicate Values رنگ می‌گیرند.', s: STYLE.text }],
      [{ v: 'حساب‌ها', s: STYLE.label }, { v: 'هر شماره حساب در یک ردیف با ' + amountSlots + ' ستون مبلغ (تنخواه/پرداخت). جمع، میانگین و وضعیت هر حساب با SUM، AVERAGE و IF محاسبه شده است.', s: STYLE.text }],
      [{ v: 'تحلیل شغلی', s: STYLE.label }, { v: 'گزارش تجمیعی بر اساس نوع شغل با COUNTIF، SUMIF و AVERAGEIF.', s: STYLE.text }],
      [{ v: 'محاسبه‌گر', s: STYLE.label }, { v: 'کادر شرط زنده: نوع شغل را از فهرست انتخاب کنید تا تعداد پرسنل، جمع مبالغ و میانگین به‌صورت فرمولی محاسبه شود.', s: STYLE.text }],
      [{ v: 'لیست‌ها', s: STYLE.label }, { v: 'منبع فهرست‌های کشویی (پنهان). می‌توانید گزینه‌های آن را تغییر دهید.', s: STYLE.text }],
      [],
      [{ v: `تاریخ تولید گزارش: ${generatedAt}`, s: STYLE.subtitle }],
      [{ v: `تعداد پرسنل: ${n} نفر — تعداد کاربرگ‌ها: ۶`, s: STYLE.subtitle }],
    ],
    colWidths: [22, 120],
    noGridLines: true,
    defaultRowHeight: 20,
  };

  // ---- Sheet 2: personnel table --------------------------------------
  // First/last name are still importable; the master table keeps a single
  // «نام و نام خانوادگی» column to stay readable.
  const personCols = STUDIO_FIELDS.filter(
    (col) => col.id !== 'firstName' && col.id !== 'lastName'
  );
  const headerRowNo = 4; // 1-based
  const firstDataRow = headerRowNo + 1;
  const lastDataRow = firstDataRow + Math.max(0, n - 1);

  // +1 because column A holds the row index
  const accountColStart = 1 + personCols.findIndex((c) => c.id === 'accountNational');
  const accountColEnd = 1 + personCols.findIndex((c) => c.id === 'sheba');
  const nationalIdCol = 1 + personCols.findIndex((c) => c.id === 'nationalId');
  const jobTypeCol = 1 + personCols.findIndex((c) => c.id === 'jobType');
  const isActiveCol = 1 + personCols.findIndex((c) => c.id === 'isActive');
  const accountsCountCol = 1 + personCols.length;
  const nationalDupCol = accountsCountCol + 1;
  const accountKeyCol = accountsCountCol + 2;
  const rangeNational = `$${colLetter(nationalIdCol)}$${firstDataRow}:$${colLetter(
    nationalIdCol
  )}$${Math.max(firstDataRow, lastDataRow)}`;

  const duplicateNationalIds = new Set(
    Array.from(
      list.reduce((acc, p) => {
        if (p.nationalId) acc.set(p.nationalId, (acc.get(p.nationalId) ?? 0) + 1);
        return acc;
      }, new Map<string, number>())
    )
      .filter(([, count]) => count > 1)
      .map(([id]) => id)
  );

  const personRows: RowSpec[] = list.map((person, idx) => {
    const rowNo = firstDataRow + idx;
    const strip = idx % 2 === 1;
    const baseStyle = strip ? STYLE.stripText : STYLE.text;
    const numberStyle = strip ? STYLE.stripNumber : STYLE.number;
    const nameStyle = strip ? STYLE.stripText : STYLE.text;
    const cells = personCols.map((field) => {
      const value = getFieldValue(person, field.id);
      if (field.id === 'childrenCount') {
        return { v: person.childrenCount || 0, s: numberStyle } as CellSpec;
      }
      if (field.kind === 'account' || field.id === 'nationalId' || field.id === 'personnelCode' || field.id === 'mobileNumber' || field.id === 'workPhone') {
        return { v: value, s: strip ? STYLE.stripText : STYLE.code } as CellSpec;
      }
      return { v: value, s: nameStyle } as CellSpec;
    });
    // Leading row number + helper formula columns
    const withIndex: RowSpec = [
      { v: idx + 1, s: numberStyle },
      ...cells,
      // تعداد حساب‌های ثبت‌شده
      {
        f: `COUNTA(${cellRef(rowNo, accountColStart)}:${cellRef(rowNo, accountColEnd)})`,
        v: person.accounts.filter((a) => a.number).length,
        s: numberStyle,
      },
      // پرچم کد ملی تکراری
      {
        f: `IF(AND(${cellRef(rowNo, nationalIdCol)}<>"",COUNTIF(${rangeNational},${cellRef(rowNo, nationalIdCol)})>1),"کد ملی تکراری","سالم")`,
        v: duplicateNationalIds.has(person.nationalId) ? 'کد ملی تکراری' : 'سالم',
        s: baseStyle,
      },
      // کلید ترکیبی حساب‌ها برای تشخیص حساب تکراری
      {
        f: `TRIM(${cellRef(rowNo, accountColStart)}&" | "&${cellRef(rowNo, accountColStart + 1)}&" | "&${cellRef(rowNo, accountColStart + 2)}&" | "&${cellRef(rowNo, accountColStart + 3)})`,
        v: person.accounts
          .filter((a) => a.fieldId !== 'sheba')
          .map((a) => a.number)
          .join(' | '),
        s: baseStyle,
      },
    ];
    return withIndex;
  });

  const personHeaders = [
    'ردیف',
    ...personCols.map((c) => c.label),
    'تعداد حساب',
    'کد ملی تکراری',
    'ترکیب حساب‌ها',
  ];
  const personWidths = [
    6,
    ...personCols.map((c) => (c.kind === 'account' ? 23 : c.group === 'identity' ? 18 : 16)),
    11,
    15,
    40,
  ];

  const lastColLetter = colLetter(personHeaders.length - 1);

  const personTotals: RowSpec = personHeaders.map((_, colIdx) => {
    if (colIdx === 0) return { v: 'جمع / تعداد', s: STYLE.total };
    if (colIdx === 1) return { v: `${n} نفر`, s: STYLE.total };
    if (colIdx === 1 + personCols.findIndex((c) => c.id === 'childrenCount')) {
      return {
        f: n > 0 ? `SUM(${cellRef(firstDataRow, colIdx)}:${cellRef(lastDataRow, colIdx)})` : '0',
        v: list.reduce((s, p) => s + (p.childrenCount || 0), 0),
        s: STYLE.total,
      };
    }
    if (colIdx === 1 + personCols.length) {
      return {
        f: n > 0 ? `SUM(${cellRef(firstDataRow, colIdx)}:${cellRef(lastDataRow, colIdx)})` : '0',
        v: list.reduce((s, p) => s + p.accounts.filter((a) => a.number).length, 0),
        s: STYLE.total,
      };
    }
    if (colIdx === nationalDupCol) {
      const dupRange = `${cellRef(firstDataRow, colIdx)}:${cellRef(Math.max(firstDataRow, lastDataRow), colIdx)}`;
      return {
        f: `IF(COUNTIF(${dupRange},"کد ملی تکراری")>0,"دارد: "&COUNTIF(${dupRange},"کد ملی تکراری"),"بدون تکرار")`,
        v: duplicateNationalIds.size > 0 ? `دارد: ${duplicateNationalIds.size}` : 'بدون تکرار',
        s: STYLE.total,
      };
    }
    return { v: '', s: STYLE.total };
  });

  const accountColLetters = ACCOUNT_FIELDS.map((_, i) => colLetter(accountColStart + i));
  const conditional: WorksheetSpec['conditionalRules'] = [
    ...accountColLetters.map((letter, i) => ({
      sqref: `${letter}${firstDataRow}:${letter}${Math.max(firstDataRow, lastDataRow)}`,
      type: 'duplicateValues' as const,
      dxfId: DXF.red,
      priority: i + 30,
    })),
    {
      sqref: `${colLetter(nationalIdCol)}${firstDataRow}:${colLetter(nationalIdCol)}${Math.max(firstDataRow, lastDataRow)}`,
      type: 'duplicateValues',
      dxfId: DXF.red,
      priority: 20,
    },
    {
      sqref: `${colLetter(nationalDupCol)}${firstDataRow}:${colLetter(nationalDupCol)}${Math.max(firstDataRow, lastDataRow)}`,
      type: 'expression',
      formula: `COUNTIF(${colLetter(nationalDupCol)}$${firstDataRow}:${colLetter(nationalDupCol)}$${Math.max(firstDataRow, lastDataRow)},${colLetter(nationalDupCol)}${firstDataRow})>1`,
      dxfId: DXF.amber,
      priority: 21,
    },
  ];

  const jobTypes = Array.from(
    new Set(list.map((p) => p.jobType.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fa'));

  const amountTotalByJob = (job: string) =>
    list
      .filter((p) => p.jobType.trim() === job.trim())
      .reduce(
        (sum, p) => sum + p.accounts.reduce((s, a) => s + a.amounts.reduce((x, y) => x + y, 0), 0),
        0
      );

  const personnelSheet: WorksheetSpec = tableSheet({
    name: 'پرسنل',
    title: options.title,
    subtitle:
      (options.subtitle ? `${options.subtitle} — ` : '') +
      `پایگاه جامع پرسنل (${n} نفر) | تاریخ: ${generatedAt} | شماره حساب‌های تکراری به‌صورت خودکار قرمز می‌شوند`,
    headers: personHeaders,
    widths: personWidths,
    rows: personRows,
    totalsRow: n > 0 ? personTotals : null,
    freezeRow: headerRowNo,
    tabColor: 'FF0F766E',
    validations: [
      {
        sqref: `${colLetter(jobTypeCol)}${firstDataRow}:${colLetter(jobTypeCol)}${Math.max(firstDataRow + 200, firstDataRow)}`,
        listRange: 'لیست‌ها!$A$2:$A$60',
        promptTitle: 'نوع شغل',
        prompt: 'نوع شغل را از فهرست انتخاب کنید یا تایپ کنید.',
      },
      {
        sqref: `${colLetter(isActiveCol)}${firstDataRow}:${colLetter(isActiveCol)}${Math.max(firstDataRow + 200, firstDataRow)}`,
        listRange: 'لیست‌ها!$B$2:$B$3',
        promptTitle: 'وضعیت پرسنلی',
        prompt: 'فعال یا غیرفعال',
      },
    ],
    conditionalRules: conditional,
  });
  // ensure title merges cover full width
  personnelSheet.merges = [`A1:${lastColLetter}1`, `A2:${lastColLetter}2`];

  // ---- Sheet 3: accounts long format ---------------------------------
  const amountHeaders = Array.from({ length: amountSlots }, (_, i) => `مبلغ ${i + 1}`);
  const accountHeaders = [
    'ردیف',
    'نام و نام خانوادگی',
    'کد ملی',
    'نوع شغل',
    'سمت',
    'محل خدمت',
    'برچسب حساب',
    'شماره حساب',
    ...amountHeaders,
    'جمع مبالغ',
    'میانگین',
    'تعداد اقساط ثبت‌شده',
    'وضعیت',
    'شماره حساب تکراری',
  ];
  const accountWidths = [6, 24, 14, 16, 18, 18, 18, 24, ...amountHeaders.map(() => 14), 16, 14, 13, 14, 17];

  const accountFirstDataRow = 5;
  let accRow = accountFirstDataRow;
  const accountRows: RowSpec[] = [];
  let accIndex = 0;
  for (const person of list) {
    for (const account of person.accounts) {
      accIndex += 1;
      const amounts: CellSpec[] = amountSlotsOf(account.amounts, amountSlots);
      const startCol = 8; // 0-based index of first amount col
      const sumFirst = cellRef(accRow, startCol);
      const sumLast = cellRef(accRow, startCol + amountSlots - 1);
      const sumCol = 8 + amountSlots;
      const avgCol = sumCol + 1;
      const countCol = avgCol + 1;
      const statusCol = countCol + 1;
      accountRows.push([
        { v: accIndex, s: STYLE.number },
        { v: person.fullName, s: STYLE.text },
        { v: person.nationalId, s: STYLE.code },
        { v: person.jobType, s: STYLE.text },
        { v: person.jobTitle, s: STYLE.text },
        { v: person.workLocation, s: STYLE.text },
        { v: account.label, s: STYLE.text },
        { v: account.number, s: STYLE.code },
        ...amounts,
        {
          f: `SUM(${sumFirst}:${sumLast})`,
          v: account.amounts.reduce((s, x) => s + x, 0),
          s: STYLE.money,
        },
        {
          f: `IFERROR(AVERAGE(${sumFirst}:${sumLast}),0)`,
          v: 0,
          s: STYLE.number,
        },
        {
          f: `COUNTIF(${sumFirst}:${sumLast},">0")`,
          v: account.amounts.filter((x) => x > 0).length,
          s: STYLE.number,
        },
        {
          f: `IF(${cellRef(accRow, sumCol)}>0,"دارد","بدون مبلغ")`,
          v: account.amounts.some((x) => x > 0) ? 'دارد' : 'بدون مبلغ',
          s: STYLE.text,
        },
        {
          f: `IF(${cellRef(accRow, 7)}="","",IF(COUNTIF($H$${accountFirstDataRow}:$H$${accountFirstDataRow + Math.max(0, list.length * ACCOUNT_FIELDS.length - 1)},${cellRef(accRow, 7)})>1,"تکراری","سالم"))`,
          v: 'سالم',
          s: STYLE.text,
        },
      ]);
      accRow += 1;
    }
  }
  const accountLastDataRow = accountFirstDataRow + accountRows.length - 1;

  const accountTotals: RowSpec = accountHeaders.map((_, colIdx) => {
    if (colIdx === 0) return { v: 'جمع', s: STYLE.total };
    if (colIdx === 1) return { v: `${list.length} نفر`, s: STYLE.total };
    if (colIdx >= 8 && colIdx < 8 + amountSlots + 1) {
      const letter = colLetter(colIdx);
      return {
        f:
          accountRows.length > 0
            ? `SUM(${letter}${accountFirstDataRow}:${letter}${accountLastDataRow})`
            : '0',
        v: 0,
        s: STYLE.total,
      };
    }
    if (colIdx === 8 + amountSlots + 2) {
      return {
        f:
          accountRows.length > 0
            ? `SUM(${colLetter(colIdx)}${accountFirstDataRow}:${colLetter(colIdx)}${accountLastDataRow})`
            : '0',
        v: 0,
        s: STYLE.total,
      };
    }
    return { v: '', s: STYLE.total };
  });

  const accountsSheet = tableSheet({
    name: 'حساب‌ها',
    title: 'دفتر شماره حساب‌ها و مبالغ (تنخواه / پرداخت)',
    subtitle: `هر شماره حساب یک ردیف دارد و ${amountSlots} ستون مبلغ برای ثبت اعداد جدید. جمع و میانگین هر ردیف با فرمول محاسبه می‌شود.`,
    headers: accountHeaders,
    widths: accountWidths,
    rows: accountRows,
    totalsRow: accountRows.length > 0 ? accountTotals : null,
    freezeRow: 4,
    tabColor: 'FF0EA5E9',
    conditionalRules: [
      {
        sqref: `H${accountFirstDataRow}:H${Math.max(accountFirstDataRow, accountLastDataRow)}`,
        type: 'duplicateValues',
        dxfId: DXF.red,
        priority: 5,
      },
    ],
  });
  accountsSheet.merges = [`A1:${colLetter(accountHeaders.length - 1)}1`, `A2:${colLetter(accountHeaders.length - 1)}2`];

  // ---- Sheet 4: job analysis -----------------------------------------
  const analysisFirstRow = 5;
  const jobRows: RowSpec[] = jobTypes.map((job, idx) => {
    const rowNo = analysisFirstRow + idx;
    return [
      { v: job, s: STYLE.text },
      {
        f: `COUNTIF(${quoteSheetName('پرسنل')}!$${colLetter(jobTypeCol)}$${firstDataRow}:$${colLetter(jobTypeCol)}$${Math.max(firstDataRow, lastDataRow)},${cellRef(rowNo, 0)})`,
        v: list.filter((p) => p.jobType === job).length,
        s: STYLE.number,
      },
      {
        f: `COUNTIFS(${quoteSheetName('پرسنل')}!$${colLetter(jobTypeCol)}$${firstDataRow}:$${colLetter(jobTypeCol)}$${Math.max(firstDataRow, lastDataRow)},${cellRef(rowNo, 0)},${quoteSheetName('پرسنل')}!$${colLetter(isActiveCol)}$${firstDataRow}:$${colLetter(isActiveCol)}$${Math.max(firstDataRow, lastDataRow)},"فعال")`,
        v: list.filter((p) => p.jobType === job && p.isActive).length,
        s: STYLE.number,
      },
      {
        f: `SUMIF(${quoteSheetName('حساب‌ها')}!$D$${accountFirstDataRow}:$D$${Math.max(accountFirstDataRow, accountLastDataRow)},${cellRef(rowNo, 0)},${quoteSheetName('حساب‌ها')}!$${colLetter(8 + amountSlots)}$${accountFirstDataRow}:$${colLetter(8 + amountSlots)}$${Math.max(accountFirstDataRow, accountLastDataRow)})`,
        v: 0,
        s: STYLE.money,
      },
      {
        f: `IFERROR(AVERAGEIF(${quoteSheetName('حساب‌ها')}!$D$${accountFirstDataRow}:$D$${Math.max(accountFirstDataRow, accountLastDataRow)},${cellRef(rowNo, 0)},${quoteSheetName('حساب‌ها')}!$${colLetter(8 + amountSlots)}$${accountFirstDataRow}:$${colLetter(8 + amountSlots)}$${Math.max(accountFirstDataRow, accountLastDataRow)}),0)`,
        v: 0,
        s: STYLE.money,
      },
      {
        f: `IF(B${rowNo}>0,ROUND(D${rowNo}/B${rowNo},0),0)`,
        v: 0,
        s: STYLE.money,
      },
      {
        f: `IF(B${rowNo}=0,"—","پوشش داده شده")`,
        v: jobTypes.length > 0 ? 'پوشش داده شده' : '—',
        s: STYLE.text,
      },
    ];
  });
  const jobTotals: RowSpec = [
    { v: 'جمع کل', s: STYLE.total },
    ...Array.from({ length: 6 }, (_, i) => {
      const letter = colLetter(i + 1);
      return {
        f:
          jobRows.length > 0
            ? `SUM(${letter}${analysisFirstRow}:${letter}${analysisFirstRow + jobRows.length - 1})`
            : '0',
        v: 0,
        s: STYLE.total,
      } as CellSpec;
    }),
  ];

  const analysisSheet = tableSheet({
    name: 'تحلیل شغلی',
    title: 'گزارش تجمیعی بر اساس نوع شغل',
    subtitle: 'همه اعداد این کاربرگ با COUNTIF / COUNTIFS / SUMIF / AVERAGEIF از کاربرگ پرسنل و حساب‌ها محاسبه می‌شوند.',
    headers: ['نوع شغل', 'تعداد پرسنل', 'تعداد فعال', 'جمع مبالغ', 'میانگین مبلغ', 'میانگین به ازای نفر', 'وضعیت'],
    widths: [24, 13, 13, 18, 16, 18, 16],
    rows: jobRows,
    totalsRow: jobRows.length > 0 ? jobTotals : null,
    freezeRow: 4,
    tabColor: 'FF7C3AED',
  });
  analysisSheet.merges = ['A1:G1', 'A2:G2'];

  // ---- Sheet 5: live calculator --------------------------------------
  const topJob = (() => {
    const counts = new Map<string, number>();
    for (const p of list) {
      const key = p.jobType.trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? jobTypes[0] ?? '';
  })();
  const calc: WorksheetSpec = {
    name: 'محاسبه‌گر',
    rows: [
      [{ v: 'کادر شرط زنده — محاسبه‌گر گزارش', s: STYLE.title }],
      [{ v: 'مقدار سلول زردرنگ را تغییر دهید؛ تمام نتایج پایین به‌صورت فرمولی به‌روز می‌شوند.', s: STYLE.subtitle }],
      [],
      [{ v: 'نوع شغل مورد نظر', s: STYLE.label }, { v: topJob, s: STYLE.header }, { v: 'از فهرست کشویی انتخاب کنید', s: STYLE.note }],
      [{ v: 'حداقل مبلغ (اختیاری)', s: STYLE.label }, { v: 0, s: STYLE.header }, { v: 'مثلاً 5,000,000', s: STYLE.note }],
      [{ v: 'شرط دوم: فقط پرسنل فعال؟', s: STYLE.label }, { v: 'بله', s: STYLE.header }, { v: 'بله / خیر', s: STYLE.note }],
      [],
      [{ v: 'شاخص', s: STYLE.header }, { v: 'مقدار (فرمول زنده)', s: STYLE.header }, { v: 'توضیح', s: STYLE.header }],
      [
        { v: 'تعداد پرسنل این نوع شغل', s: STYLE.label },
        {
          f: `COUNTIF(${quoteSheetName('پرسنل')}!$${colLetter(jobTypeCol)}$${firstDataRow}:$${colLetter(jobTypeCol)}$${Math.max(firstDataRow, lastDataRow)},$B$4)`,
          v: list.filter((p) => p.jobType === topJob).length,
          s: STYLE.number,
        },
        { v: 'COUNTIF روی ستون نوع شغل', s: STYLE.text },
      ],
      [
        { v: 'تعداد فعال این نوع شغل', s: STYLE.label },
        {
          f: `IF($B$6="بله",COUNTIFS(${quoteSheetName('پرسنل')}!$${colLetter(jobTypeCol)}$${firstDataRow}:$${colLetter(jobTypeCol)}$${Math.max(firstDataRow, lastDataRow)},$B$4,${quoteSheetName('پرسنل')}!$${colLetter(isActiveCol)}$${firstDataRow}:$${colLetter(isActiveCol)}$${Math.max(firstDataRow, lastDataRow)},"فعال"),COUNTIF(${quoteSheetName('پرسنل')}!$${colLetter(jobTypeCol)}$${firstDataRow}:$${colLetter(jobTypeCol)}$${Math.max(firstDataRow, lastDataRow)},$B$4))`,
          v: list.filter((p) => p.jobType === topJob && p.isActive).length,
          s: STYLE.number,
        },
        { v: 'COUNTIFS با شرط وضعیت', s: STYLE.text },
      ],
      [
        { v: 'جمع مبالغ این نوع شغل', s: STYLE.label },
        {
          f: `SUMIF(${quoteSheetName('حساب‌ها')}!$D$${accountFirstDataRow}:$D$${Math.max(accountFirstDataRow, accountLastDataRow)},$B$4,${quoteSheetName('حساب‌ها')}!$${colLetter(8 + amountSlots)}$${accountFirstDataRow}:$${colLetter(8 + amountSlots)}$${Math.max(accountFirstDataRow, accountLastDataRow)})`,
          v: amountTotalByJob(topJob),
          s: STYLE.money,
        },
        { v: 'SUMIF روی جمع مبالغ حساب‌ها', s: STYLE.text },
      ],
      [
        { v: 'تعداد مبالغ بزرگ‌تر از حداقل', s: STYLE.label },
        {
          f: `COUNTIFS(${quoteSheetName('حساب‌ها')}!$D$${accountFirstDataRow}:$D$${Math.max(accountFirstDataRow, accountLastDataRow)},$B$4,${quoteSheetName('حساب‌ها')}!$${colLetter(8 + amountSlots)}$${accountFirstDataRow}:$${colLetter(8 + amountSlots)}$${Math.max(accountFirstDataRow, accountLastDataRow)},">"&$B$5)`,
          v: 0,
          s: STYLE.number,
        },
        { v: 'COUNTIFS با شرط مبلغ', s: STYLE.text },
      ],
      [
        { v: 'تعداد پرسنل بدون شماره حساب', s: STYLE.label },
        {
          f: `COUNTIF(${quoteSheetName('پرسنل')}!$${colLetter(1 + personCols.length)}$${firstDataRow}:$${colLetter(1 + personCols.length)}$${Math.max(firstDataRow, lastDataRow)},0)`,
          v: list.filter((p) => p.accounts.every((a) => !a.number)).length,
          s: STYLE.number,
        },
        { v: 'COUNTIF روی ستون تعداد حساب', s: STYLE.text },
      ],
      [
        { v: 'تعداد کد ملی تکراری', s: STYLE.label },
        {
          f: `COUNTIF(${quoteSheetName('پرسنل')}!$${colLetter(2 + personCols.length)}$${firstDataRow}:$${colLetter(2 + personCols.length)}$${Math.max(firstDataRow, lastDataRow)},"کد ملی تکراری")`,
          v: 0,
          s: STYLE.number,
        },
        { v: 'شمارش پرچم تکرار', s: STYLE.text },
      ],
    ],
    colWidths: [32, 24, 42],
    validations: [
      {
        sqref: 'B4',
        listRange: 'لیست‌ها!$A$2:$A$60',
        promptTitle: 'نوع شغل',
        prompt: 'نوع شغل را انتخاب کنید',
      },
      {
        sqref: 'B6',
        listRange: 'لیست‌ها!$B$2:$B$3',
        promptTitle: 'فقط فعال؟',
        prompt: 'بله یا خیر',
      },
    ],
    tabColor: 'FFF59E0B',
  };
  calc.merges = ['A1:C1', 'A2:C2'];

  // ---- Sheet 6: hidden lists -----------------------------------------
  const lists: WorksheetSpec = {
    name: 'لیست‌ها',
    hidden: true,
    rows: [
      [{ v: 'نوع شغل' }, { v: 'وضعیت' }],
      ...Array.from({ length: Math.max(jobTypes.length, 1) }, (_, i) => [
        { v: jobTypes[i] ?? (i === 0 ? 'کارشناس' : '') },
        { v: i === 0 ? 'فعال' : i === 1 ? 'غیرفعال' : '' },
      ]),
      [{ v: 'مدیر' }],
      [{ v: 'کارشناس' }],
      [{ v: 'کارمند' }],
      [{ v: 'کارگر' }],
      [{ v: 'پیمانکار' }],
    ],
    colWidths: [26, 16],
  };

  return buildXlsxWorkbook(
    [guide, personnelSheet, accountsSheet, analysisSheet, calc, lists],
    { title: options.title, creator: 'کارگاه اکسل — پایگاه جامع پرسنل' }
  );
}

function amountSlotsOf(amounts: ReadonlyArray<number>, slots: number): CellSpec[] {
  return Array.from({ length: slots }, (_, i) => ({
    v: amounts[i] ?? 0,
    s: STYLE.money,
  }));
}

/* ------------------------------------------------------------------ */
/* 2) Comparison workbook                                              */
/* ------------------------------------------------------------------ */

export interface ComparisonExportOptions extends ExportMeta {
  firstFileName: string;
  secondFileName: string;
  keyLabel: string;
  duplicateScopeLabel: string;
}

function comparisonSheetRows(
  rows: ReadonlyArray<ComparisonRow>,
  first: StudioSheet,
  second: StudioSheet,
  statusTag: string
): { headers: string[]; widths: number[]; rows: RowSpec[] } {
  const firstCount = first.headers.length;
  const headers = [
    'ردیف',
    `نام فایل: ${first.fileName}`,
    ...first.headers,
    `نام فایل: ${second.fileName}`,
    ...second.headers,
    'شماره ردیف در فایل اول',
    'شماره ردیف در فایل دوم',
    'وضعیت تطابق',
    'تعداد در فایل اول',
    'تعداد در فایل دوم',
    'محل تکرار',
  ];
  const widths = [
    6,
    16,
    ...first.headers.map(() => 16),
    16,
    ...second.headers.map(() => 16),
    12,
    12,
    14,
    14,
    14,
    16,
  ];
  const data: RowSpec[] = rows.map((row, idx) => {
    const firstCells = first.headers.map((_, i) => ({
      v: row.first?.cells[i] ?? '',
      s: STYLE.text,
    }));
    const secondCells = second.headers.map((_, i) => ({
      v: row.second?.cells[i] ?? '',
      s: STYLE.text,
    }));
    return [
      { v: idx + 1, s: STYLE.number },
      { v: first.fileName, s: STYLE.text },
      ...firstCells,
      { v: second.fileName, s: STYLE.text },
      ...secondCells,
      { v: row.first?.rowNumber ?? '', s: STYLE.number },
      { v: row.second?.rowNumber ?? '', s: STYLE.number },
      { v: statusTag, s: STYLE.text },
      { v: row.occurrencesFirst || row.extraFirst.length + (row.first ? 1 : 0), s: STYLE.number },
      { v: row.occurrencesSecond || row.extraSecond.length + (row.second ? 1 : 0), s: STYLE.number },
      {
        v:
          row.occurrencesFirst > 1 && row.occurrencesSecond > 1
            ? 'در هر دو فایل'
            : row.occurrencesFirst > 1
              ? 'در فایل اول'
              : row.occurrencesSecond > 1
                ? 'در فایل دوم'
                : 'بدون تکرار',
        s: STYLE.text,
      },
    ];
  });
  return { headers, widths, rows: data };
}

export function buildComparisonWorkbook(
  first: StudioSheet,
  second: StudioSheet,
  result: CompareResult,
  options: ComparisonExportOptions
): Uint8Array {
  const generatedAt = options.generatedAt ?? todayJalaliLike();
  const both = result.rows.filter((r) => r.occurrencesFirst > 0 && r.occurrencesSecond > 0);
  const onlyFirst = result.rows.filter((r) => r.occurrencesFirst > 0 && r.occurrencesSecond === 0);
  const onlySecond = result.rows.filter((r) => r.occurrencesFirst === 0 && r.occurrencesSecond > 0);
  const duplicates = result.rows.filter((r) => r.occurrencesFirst > 1 || r.occurrencesSecond > 1);

  const sections: Array<{
    name: string;
    title: string;
    tag: string;
    rows: ComparisonRow[];
    color: string;
    dxf?: number;
  }> = [
    { name: 'مشترک', title: 'ردیف‌های مشترک بین دو فایل', tag: 'مشترک', rows: both, color: 'FF047857', dxf: DXF.green },
    { name: 'فقط فایل اول', title: 'فقط در فایل اول وجود دارد', tag: 'فقط فایل اول', rows: onlyFirst, color: 'FFF59E0B', dxf: DXF.amber },
    { name: 'فقط فایل دوم', title: 'فقط در فایل دوم وجود دارد', tag: 'فقط فایل دوم', rows: onlySecond, color: 'FFB91C1C', dxf: DXF.red },
    { name: 'تکراری‌ها', title: 'کلیدهای تکراری در هر فایل', tag: 'تکراری', rows: duplicates, color: 'FF7C3AED', dxf: DXF.red },
  ];

  const dataSheets: WorksheetSpec[] = sections.map((section) => {
    const { headers, widths, rows } = comparisonSheetRows(section.rows, first, second, section.tag);
    const sheet = tableSheet({
      name: section.name,
      title: section.title,
      subtitle: `کلید مقایسه: ${options.keyLabel} | ${section.rows.length} ردیف | تاریخ: ${generatedAt}`,
      headers,
      widths,
      rows,
      freezeRow: 4,
      tabColor: section.color,
      conditionalRules: [
        {
          sqref: `A1:${colLetter(headers.length - 1)}${Math.max(4, 3 + Math.max(rows.length, 1))}`,
          type: 'expression',
          formula: '$B4<>""',
          dxfId: section.dxf ?? DXF.amber,
          priority: 40,
        },
      ],
    });
    sheet.merges = [`A1:${colLetter(headers.length - 1)}1`, `A2:${colLetter(headers.length - 1)}2`];
    return sheet;
  });

  const summaryFirstRow = 9;
  const sheetNames = sections.map((s) => quoteSheetName(s.name));

  const summary: WorksheetSpec = {
    name: 'خلاصه',
    rows: [
      [{ v: options.title, s: STYLE.title }],
      [{ v: `${generatedAt} | گزارش مقایسه دو فایل اکسل`, s: STYLE.subtitle }],
      [],
      [{ v: 'فایل اول', s: STYLE.label }, { v: first.fileName, s: STYLE.text }, { v: `${first.rows.length} ردیف`, s: STYLE.text }],
      [{ v: 'فایل دوم', s: STYLE.label }, { v: second.fileName, s: STYLE.text }, { v: `${second.rows.length} ردیف`, s: STYLE.text }],
      [{ v: 'کلید مقایسه', s: STYLE.label }, { v: options.keyLabel, s: STYLE.text }, { v: 'مبنای تطبیق ردیف‌ها', s: STYLE.note }],
      [{ v: 'روش تشخیص تکرار', s: STYLE.label }, { v: options.duplicateScopeLabel, s: STYLE.text }, { v: '', s: STYLE.note }],
      [],
      [{ v: 'شاخص', s: STYLE.header }, { v: 'تعداد (فرمول زنده)', s: STYLE.header }, { v: 'توضیح', s: STYLE.header }],
      [
        { v: 'ردیف‌های مشترک', s: STYLE.label },
        {
          f: `COUNTA(${sheetNames[0]}!$A$5:$A$5000)`,
          v: both.length,
          s: STYLE.number,
        },
        { v: 'در هر دو فایل پیدا شد', s: STYLE.text },
      ],
      [
        { v: 'فقط در فایل اول', s: STYLE.label },
        { f: `COUNTA(${sheetNames[1]}!$A$5:$A$5000)`, v: onlyFirst.length, s: STYLE.number },
        { v: 'در فایل دوم نیست', s: STYLE.text },
      ],
      [
        { v: 'فقط در فایل دوم', s: STYLE.label },
        { f: `COUNTA(${sheetNames[2]}!$A$5:$A$5000)`, v: onlySecond.length, s: STYLE.number },
        { v: 'در فایل اول نیست', s: STYLE.text },
      ],
      [
        { v: 'کلیدهای تکراری', s: STYLE.label },
        { f: `COUNTA(${sheetNames[3]}!$A$5:$A$5000)`, v: duplicates.length, s: STYLE.number },
        { v: 'بیش از یک بار تکرار شده', s: STYLE.text },
      ],
      [
        { v: 'جمع ردیف‌های بررسی‌شده', s: STYLE.label },
        { f: `SUM(B${summaryFirstRow}:B${summaryFirstRow + 3})`, v: both.length + onlyFirst.length + onlySecond.length + duplicates.length, s: STYLE.number },
        { v: 'جمع چهار شاخص بالا', s: STYLE.text },
      ],
      [],
      [{ v: 'نتیجه نهایی (متن خودکار)', s: STYLE.label }],
      [
        {
          f: `"از "&TEXT(${first.rows.length},"#,##0")&" ردیف فایل اول و "&TEXT(${second.rows.length},"#,##0")&" ردیف فایل دوم، "&TEXT(B${summaryFirstRow},"#,##0")&" ردیف مشترک، "&TEXT(B${summaryFirstRow + 1},"#,##0")&" ردیف فقط در فایل اول، "&TEXT(B${summaryFirstRow + 2},"#,##0")&" ردیف فقط در فایل دوم و "&TEXT(B${summaryFirstRow + 3},"#,##0")&" کلید تکراری شناسایی شد."`,
          v: '',
          s: STYLE.note,
        },
      ],
      [],
      [{ v: 'توجه: تمام اعداد این صفحه با فرمول COUNTA و SUM از کاربرگ‌های نتیجه محاسبه می‌شوند و با تغییر داده‌ها به‌روز می‌شوند.', s: STYLE.subtitle }],
    ],
    colWidths: [30, 22, 46],
    merges: ['A1:C1', 'A2:C2', 'A16:C17'],
    tabColor: 'FF0F766E',
    defaultRowHeight: 20,
  };

  return buildXlsxWorkbook([summary, ...dataSheets], {
    title: options.title,
    creator: 'کارگاه اکسل — مقایسه فایل‌ها',
  });
}

/* ------------------------------------------------------------------ */
/* 3) Duplicate hunting workbook                                       */
/* ------------------------------------------------------------------ */

export function buildDuplicatesWorkbook(
  sheet: StudioSheet,
  fieldLabel: string,
  fieldIndex: number,
  groups: ReadonlyArray<DuplicateGroupRow>,
  options: ExportMeta
): Uint8Array {
  const generatedAt = options.generatedAt ?? todayJalaliLike();
  const totalDuplicateRows = groups.reduce((sum, g) => sum + g.rows.length - 1, 0);

  const rows: RowSpec[] = [];
  let idx = 1;
  for (const group of groups) {
    group.rows.forEach((row, occurrenceIdx) => {
      rows.push([
        { v: idx, s: STYLE.number },
        { v: group.value, s: STYLE.code },
        { v: row.rowNumber, s: STYLE.number },
        { v: sheet.headers.map((h, i) => `${h}: ${row.cells[i] ?? ''}`).join(' | '), s: STYLE.text },
        { v: occurrenceIdx === 0 ? 'اصل' : 'تکرار', s: occurrenceIdx === 0 ? STYLE.text : STYLE.warn },
      ]);
      idx += 1;
    });
  }

  const main = tableSheet({
    name: 'تکراری‌ها',
    title: options.title,
    subtitle: `ستون بررسی‌شده: ${fieldLabel} | فایل: ${sheet.fileName} | ${groups.length} مقدار تکراری، ${totalDuplicateRows} ردیف اضافه | ${generatedAt}`,
    headers: ['ردیف', fieldLabel, 'شماره ردیف در فایل', 'تمام ستون‌های ردیف', 'وضعیت'],
    widths: [7, 26, 14, 80, 12],
    rows,
    freezeRow: 4,
    tabColor: 'FFB91C1C',
    conditionalRules: [
      {
        sqref: `B5:B${Math.max(5, 4 + rows.length)}`,
        type: 'duplicateValues',
        dxfId: DXF.red,
        priority: 1,
      },
    ],
  });
  main.merges = ['A1:E1', 'A2:E2'];

  const summaryRows: RowSpec[] = groups.slice(0, 500).map((g, i) => [
    { v: g.value, s: STYLE.code },
    {
      f: `COUNTIF($B$5:$B$5000,A${5 + i})`,
      v: g.rows.length,
      s: STYLE.number,
    },
    {
      f: `COUNTIF($B$5:$B$5000,A${5 + i})-1`,
      v: g.rows.length - 1,
      s: STYLE.number,
    },
    { v: g.rows.map((r) => r.rowNumber).join('، '), s: STYLE.text },
  ]);

  const summary = tableSheet({
    name: 'خلاصه',
    title: 'خلاصه مقادیر تکراری',
    subtitle: 'ستون «تعداد تکرار» با فرمول COUNTIF محاسبه می‌شود.',
    headers: [fieldLabel, 'تعداد تکرار', 'تعداد اضافه', 'شماره ردیف‌ها در فایل اصلی'],
    widths: [30, 14, 14, 40],
    rows: summaryRows,
    freezeRow: 4,
    tabColor: 'FFEF4444',
  });
  summary.merges = ['A1:D1', 'A2:D2'];

  const guide: WorksheetSpec = {
    name: 'راهنما',
    rows: [
      [{ v: options.title, s: STYLE.title }],
      [],
      [{ v: 'این فایل مقادیر تکراری یک ستون را استخراج کرده است.', s: STYLE.note }],
      [],
      [{ v: 'تعداد مقادیر تکراری', s: STYLE.label }, { v: groups.length, s: STYLE.number }],
      [{ v: 'تعداد ردیف‌های اضافه', s: STYLE.label }, { v: totalDuplicateRows, s: STYLE.number }],
      [{ v: 'ستون بررسی‌شده', s: STYLE.label }, { v: fieldLabel, s: STYLE.text }],
      [{ v: 'نام فایل مبدأ', s: STYLE.label }, { v: sheet.fileName, s: STYLE.text }],
      [],
      [{ v: 'نکته: در کاربرگ «تکراری‌ها» هر مقدار تکراری فقط یک بار به عنوان «اصل» و بارهای بعدی به عنوان «تکرار» علامت‌گذاری شده است.', s: STYLE.note }],
    ],
    colWidths: [28, 60],
    noGridLines: true,
  };

  return buildXlsxWorkbook([guide, main, summary], {
    title: options.title,
    creator: 'کارگاه اکسل — استخراج تکراری‌ها',
  });
}

/* ------------------------------------------------------------------ */
/* 4) Split workbook                                                   */
/* ------------------------------------------------------------------ */

export function buildSplitWorkbook(
  sheet: StudioSheet,
  fieldLabel: string,
  groups: ReadonlyArray<SplitColumnGroup>,
  options: ExportMeta
): Uint8Array {
  const generatedAt = options.generatedAt ?? todayJalaliLike();

  const dataSheets: WorksheetSpec[] = groups.map((group, groupIdx) => {
    const rows: RowSpec[] = group.rows.map((row, idx) => [
      { v: idx + 1, s: STYLE.number },
      ...sheet.headers.map((_, i) => ({ v: row.cells[i] ?? '', s: STYLE.text })),
      { v: row.rowNumber, s: STYLE.number },
    ]);
    const headers = ['ردیف', ...sheet.headers, 'شماره ردیف در فایل مبدأ'];
    const widths = [6, ...sheet.headers.map(() => 18), 14];
    const spec = tableSheet({
      name: group.value || 'بدون مقدار',
      title: `${fieldLabel}: ${group.value || 'بدون مقدار'}`,
      subtitle: `${group.rows.length} ردیف | منبع: ${sheet.fileName} | ${generatedAt}`,
      headers,
      widths,
      rows,
      freezeRow: 4,
      tabColor: `FF${['0EA5E9', '14B8A6', '8B5CF6', 'F59E0B', 'EF4444', '22C55E'][groupIdx % 6]}`,
    });
    spec.merges = [`A1:${colLetter(headers.length - 1)}1`, `A2:${colLetter(headers.length - 1)}2`];
    return spec;
  });

  const summaryRows: RowSpec[] = groups.map((group, i) => [
    { v: group.value || 'بدون مقدار', s: STYLE.text },
    {
      f: `COUNTA(${quoteSheetName(sanitizeSheetName(group.value || 'بدون مقدار'))}!$A$5:$A$5000)`,
      v: group.rows.length,
      s: STYLE.number,
    },
    { v: sheet.fileName, s: STYLE.text },
    { v: i + 1, s: STYLE.number },
  ]);

  const summary = tableSheet({
    name: 'فهرست تفکیک',
    title: 'گزارش تفکیک گروه‌ها',
    subtitle: `تفکیک بر اساس ستون «${fieldLabel}» — تعداد هر گروه با فرمول COUNTA شمارش می‌شود.`,
    headers: ['مقدار گروه', 'تعداد ردیف (فرمول)', 'فایل مبدأ', 'شماره کاربرگ'],
    widths: [28, 18, 26, 14],
    rows: summaryRows,
    freezeRow: 4,
    tabColor: 'FF0F766E',
  });
  summary.merges = ['A1:D1', 'A2:D2'];

  return buildXlsxWorkbook([summary, ...dataSheets], {
    title: options.title,
    creator: 'کارگاه اکسل — تفکیک داده‌ها',
  });
}

/* ------------------------------------------------------------------ */
/* 5) Conditional (rule-based) report workbook                         */
/* ------------------------------------------------------------------ */

export type StudioOperator =
  | 'contains'
  | 'equals'
  | 'notEquals'
  | 'startsWith'
  | 'endsWith'
  | 'greaterThan'
  | 'lessThan'
  | 'greaterOrEqual'
  | 'lessOrEqual'
  | 'empty'
  | 'notEmpty';

export const OPERATOR_LABELS: Record<StudioOperator, string> = {
  contains: 'شامل باشد',
  equals: 'برابر باشد',
  notEquals: 'برابر نباشد',
  startsWith: 'شروع شود با',
  endsWith: 'پایان یابد با',
  greaterThan: 'بزرگ‌تر از',
  lessThan: 'کمتر از',
  greaterOrEqual: 'بزرگ‌تر یا مساوی',
  lessOrEqual: 'کمتر یا مساوی',
  empty: 'خالی باشد',
  notEmpty: 'خالی نباشد',
};

export interface ConditionRule {
  id: string;
  fieldId: StudioFieldId;
  operator: StudioOperator;
  value: string;
  /** AND by default; OR when set. */
  join?: 'and' | 'or';
}

export interface ConditionalReportOptions extends ExportMeta {
  description: string;
  rules: ReadonlyArray<ConditionRule>;
  headers: ReadonlyArray<string>;
  fieldLabels: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string | number>>;
  summary: ReadonlyArray<{ label: string; value: number; formula?: string }>;
}

export function buildConditionalReportWorkbook(
  options: ConditionalReportOptions
): Uint8Array {
  const generatedAt = options.generatedAt ?? todayJalaliLike();
  const headerRowNo = 4;
  const firstDataRow = headerRowNo + 1;
  const lastDataRow = firstDataRow + Math.max(0, options.rows.length - 1);
  const lastCol = colLetter(options.headers.length - 1);

  const criteria: WorksheetSpec = {
    name: 'کادر شرط',
    rows: [
      [{ v: options.title, s: STYLE.title }],
      [{ v: options.subtitle ?? '', s: STYLE.subtitle }],
      [],
      [{ v: 'شرط درخواستی شما (توضیح آزاد):', s: STYLE.label }],
      [{ v: options.description || '—', s: STYLE.note }],
      [],
      [{ v: 'شماره', s: STYLE.header }, { v: 'فیلد', s: STYLE.header }, { v: 'عملگر', s: STYLE.header }, { v: 'مقدار شرط', s: STYLE.header }, { v: 'اتصال', s: STYLE.header }],
      ...options.rules.map((rule, i) => [
        { v: i + 1, s: STYLE.number },
        { v: STUDIO_FIELDS.find((f) => f.id === rule.fieldId)?.label ?? rule.fieldId, s: STYLE.text },
        { v: OPERATOR_LABELS[rule.operator], s: STYLE.text },
        { v: rule.value, s: STYLE.code },
        { v: rule.join === 'or' ? 'یا' : 'و', s: STYLE.text },
      ]),
      [],
      [{ v: `تاریخ تولید: ${generatedAt}`, s: STYLE.subtitle }],
      [{ v: `تعداد ردیف‌های مطابق شرط: ${options.rows.length}`, s: STYLE.subtitle }],
    ],
    colWidths: [8, 26, 20, 24, 10],
    merges: ['A1:E1', 'A2:E2', 'A4:E4', 'A5:E5'],
    tabColor: 'FF0F766E',
  };

  const resultRows: RowSpec[] = options.rows.map((rawRow, idx) => [
    { v: idx + 1, s: STYLE.number },
    ...rawRow.map((cell) => ({
      v: cell,
      s: typeof cell === 'number' ? STYLE.money : STYLE.text,
    })),
  ]);

  const results = tableSheet({
    name: 'نتیجه شرط',
    title: 'نتیجه اعمال شرط روی داده‌ها',
    subtitle: `شرط: ${options.description || '—'} | ${options.rows.length} ردیف`,
    headers: ['ردیف', ...options.headers],
    widths: [6, ...options.headers.map(() => 18)],
    rows: resultRows,
    freezeRow: 4,
    tabColor: 'FF0EA5E9',
  });
  results.merges = [`A1:${colLetter(options.headers.length)}1`, `A2:${colLetter(options.headers.length)}2`];

  const summaryRows: RowSpec[] = options.summary.map((item) => [
    { v: item.label, s: STYLE.label },
    {
      ...(item.formula
        ? { f: item.formula }
        : { f: `COUNTA(${quoteSheetName('نتیجه شرط')}!$A$${firstDataRow}:$A$${Math.max(firstDataRow, lastDataRow)})` }),
      v: item.value,
      s: STYLE.number,
    },
  ]);

  const summary: WorksheetSpec = {
    name: 'گزارش نهایی',
    rows: [
      [{ v: 'گزارش نهایی', s: STYLE.title }],
      [{ v: `${options.title} | ${generatedAt}`, s: STYLE.subtitle }],
      [],
      [{ v: 'شرح شرط', s: STYLE.header }, { v: 'مقدار', s: STYLE.header }],
      [{ v: options.description || '—', s: STYLE.text }, { v: options.rows.length, s: STYLE.number }],
      [],
      [{ v: 'شاخص', s: STYLE.header }, { v: 'مقدار (فرمول زنده)', s: STYLE.header }],
      ...summaryRows,
    ],
    colWidths: [40, 24],
    merges: ['A1:B1', 'A2:B2', 'A5:A5'],
    tabColor: 'FF7C3AED',
  };

  return buildXlsxWorkbook([criteria, results, summary], {
    title: options.title,
    creator: 'کارگاه اکسل — گزارش شرطی',
  });
}

/* ------------------------------------------------------------------ */
/* 6) Free-form "custom export" sheet                                  */
/* ------------------------------------------------------------------ */

export function buildCustomTableWorkbook(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
  options: ExportMeta,
  numColumns: ReadonlyArray<number> = []
): Uint8Array {
  const bodyRows: RowSpec[] = rows.map((row, idx) => [
    { v: idx + 1, s: STYLE.number },
    ...row.map((cell, colIdx) => ({
      v: cell,
      s:
        typeof cell === 'number'
          ? numColumns.includes(colIdx + 1)
            ? STYLE.money
            : STYLE.number
          : STYLE.text,
    })),
  ]);
  const sheet = tableSheet({
    name: options.title.slice(0, 20) || 'گزارش',
    title: options.title,
    subtitle: options.subtitle,
    headers: ['ردیف', ...headers],
    widths: [6, ...headers.map(() => 18)],
    rows: bodyRows,
    freezeRow: 4,
    tabColor: 'FF0F766E',
  });
  sheet.merges = [`A1:${colLetter(headers.length)}1`, `A2:${colLetter(headers.length)}2`];
  return buildXlsxWorkbook([sheet], { title: options.title });
}

export function fieldIdsForHeaders(): StudioFieldId[] {
  return STUDIO_FIELDS.map((f) => f.id);
}

export { getAccountNumber };

/* ------------------------------------------------------------------ */
/* 7) Ready-to-fill templates & sample files for testing               */
/* ------------------------------------------------------------------ */

/** Blank personnel template: headers + drop-downs + pre-wired formulas. */
export function buildPersonnelTemplateWorkbook(): Uint8Array {
  const headers = STUDIO_FIELDS.map((f) => f.label);
  const sampleRows = 30;
  const headerRow = 4;
  const first = headerRow + 1;
  const last = first + sampleRows - 1;
  const rows: RowSpec[] = [];
  for (let i = 0; i < sampleRows; i += 1) {
    const rowNo = first + i;
    rows.push([
      { v: i + 1, s: STYLE.number },
      ...STUDIO_FIELDS.map(() => ({ v: '', s: STYLE.text } as CellSpec)),
      { f: `COUNTA(${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'accountNational'))}${rowNo}:${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'sheba'))}${rowNo})`, v: 0, s: STYLE.number },
      { f: `IF(AND(${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'nationalId'))}${rowNo}<>"",COUNTIF($${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'nationalId'))}$${first}:$${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'nationalId'))}$${last},${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'nationalId'))}${rowNo})>1),"کد ملی تکراری","سالم")`, v: 'سالم', s: STYLE.text },
    ]);
  }
  const sheet = tableSheet({
    name: 'پرسنل',
    title: 'الگوی پایگاه جامع پرسنل — آماده تکمیل',
    subtitle: 'ردیف‌های خالی را پر کنید؛ ستون‌های «تعداد حساب» و «کد ملی تکراری» خودکار محاسبه می‌شوند و شماره حساب‌های تکراری قرمز می‌شوند.',
    headers: ['ردیف', ...headers, 'تعداد حساب', 'کد ملی تکراری'],
    widths: [6, ...STUDIO_FIELDS.map((f) => (f.kind === 'account' ? 24 : 18)), 11, 15],
    rows,
    freezeRow: headerRow,
    tabColor: 'FF0F766E',
  });
  sheet.merges = [`A1:${colLetter(STUDIO_FIELDS.length + 2)}1`, `A2:${colLetter(STUDIO_FIELDS.length + 2)}2`];
  const nationalIdx = 1 + STUDIO_FIELDS.findIndex((f) => f.id === 'nationalId');
  const accountStart = 1 + STUDIO_FIELDS.findIndex((f) => f.id === 'accountNational');
  sheet.conditionalRules = [
    { sqref: `${colLetter(nationalIdx)}${first}:${colLetter(nationalIdx)}${last}`, type: 'duplicateValues', dxfId: DXF.red, priority: 1 },
    ...ACCOUNT_FIELDS.map((_, i) => ({
      sqref: `${colLetter(accountStart + i)}${first}:${colLetter(accountStart + i)}${last}`,
      type: 'duplicateValues' as const,
      dxfId: DXF.red,
      priority: i + 2,
    })),
  ];
  sheet.validations = [
    {
      sqref: `${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'jobType'))}${first}:${colLetter(1 + STUDIO_FIELDS.findIndex((f) => f.id === 'jobType'))}${last}`,
      listRange: 'لیست‌ها!$A$2:$A$20',
      promptTitle: 'نوع شغل',
      prompt: 'مدیر، کارشناس، کارمند، کارگر، پیمانکار...',
    },
  ];
  const lists: WorksheetSpec = {
    name: 'لیست‌ها',
    hidden: true,
    rows: [
      [{ v: 'نوع شغل' }],
      ...['مدیر', 'کارشناس', 'کارمند', 'کارگر', 'پیمانکار', 'اپراتور', 'راننده'].map((v) => [{ v }]),
    ],
    colWidths: [24],
  };
  const guide: WorksheetSpec = {
    name: 'راهنما',
    rows: [
      [{ v: 'الگوی ورود اطلاعات پرسنل', s: STYLE.title }],
      [],
      [{ v: '۱) کاربرگ «پرسنل» را تکمیل کنید (نام، کد ملی، نوع شغل، محل خدمت، شماره حساب‌ها).', s: STYLE.note }],
      [{ v: '۲) نام کاربرگ یا ترتیب ستون‌ها را تغییر ندهید تا سیستم بتواند فایل را بخواند.', s: STYLE.note }],
      [{ v: '۳) پس از تکمیل، فایل را در بخش «پایگاه جامع پرسنل» بارگذاری کنید.', s: STYLE.note }],
      [{ v: '۴) ستون‌های انتهایی فرمول دارند و نباید دستی پر شوند.', s: STYLE.note }],
    ],
    colWidths: [90],
    noGridLines: true,
  };
  return buildXlsxWorkbook([guide, sheet, lists], { title: 'الگوی پرسنل' });
}

/** A small two-file sample pair so users can try comparison immediately. */
export function buildComparisonSampleWorkbooks(): { first: Uint8Array; second: Uint8Array } {
  const headers = ['ردیف', 'نام و نام خانوادگی', 'کد ملی', 'شماره حساب ملی', 'شماره حساب جام جم'];
  const data1 = [
    ['1', 'امیرحسین رضایی', '0014589632', 'IR450170000000102548963214', 'JAM-1001'],
    ['2', 'محمدمهدی کریمی', '0014589632', 'IR120120000000458712369852', 'JAM-1002'],
    ['3', 'علیرضا شریفی', '0025478963', 'IR880190000000332145698741', 'JAM-1003'],
    ['4', 'زهرا موسوی', '0087459631', 'IR450170000000102548963214', 'JAM-1004'],
    ['5', 'سعید احمدی', '0045871269', 'IR550120000000778899665544', 'JAM-1005'],
  ];
  const data2 = [
    ['1', 'امیرحسین رضایی', '0014589632', 'IR450170000000102548963214', 'JAM-1001'],
    ['2', 'محمدمهدی کریمی', '0014589632', 'IR120120000000458712369852', 'JAM-9999'],
    ['3', 'مریم کاظمی', '0078945612', 'IR120120000000458712369852', 'JAM-1008'],
    ['4', 'زهرا موسوی', '0087459631', 'IR450170000000102548963214', 'JAM-1004'],
    ['5', 'بابک صادقی', '0056987412', 'IR770140000000223344556677', 'JAM-1009'],
  ];
  const build = (data: string[][], title: string) =>
    buildXlsxWorkbook(
      [
        tableSheet({
          name: 'لیست',
          title,
          subtitle: 'نمونه آماده برای آزمون بخش مقایسه دو فایل',
          headers,
          widths: [8, 26, 16, 28, 16],
          rows: data.map((row) =>
            row.map((c, i) => ({ v: c, s: i === 2 || i >= 3 ? STYLE.code : STYLE.text }))
          ),
          freezeRow: 4,
          tabColor: 'FF0F766E',
        }),
      ],
      { title }
    );
  return {
    first: build(data1, 'نمونه فایل اول — لیست پرسنل'),
    second: build(data2, 'نمونه فایل دوم — لیست بانک'),
  };
}
