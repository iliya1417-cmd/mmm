import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Download, FileSpreadsheet, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { formatMoney, toPersianDigits } from '../../utils/payroll';
import {
  STUDIO_FIELD_BY_ID,
  compareSheets,
  type CompareResult,
  type StudioSheet,
  type StudioFieldId,
} from '../../utils/excelStudioModel';
import { buildStudioSheet, normalizeHeader, personsFromSheet } from '../../utils/excelStudioImport';
import {
  buildComparisonSampleWorkbooks,
  buildComparisonWorkbook,
} from '../../utils/excelStudioExport';
import { downloadXlsx } from '../../utils/xlsxWorkbook';
import { parseSpreadsheetFile } from '../../utils/xlsxImport';
import { Button, Card, Field, FileDropZone, MappingEditor, Notice, inputClass } from './shared';

interface ComparisonPanelProps {
  masterSheet: StudioSheet;
}

export interface FieldOption {
  label: string;
  index: number;
}

const FIELD_IDS: StudioFieldId[] = [
  'fullName',
  'firstName',
  'lastName',
  'nationalId',
  'personnelCode',
  'jobType',
  'jobTitle',
  'department',
  'workLocation',
  'accountNational',
  'accountJamjam',
  'accountSoroush',
  'accountOther',
  'sheba',
  'bankName',
  'mobileNumber',
  'hireDate',
];

function fieldsFromSheet(sheet: StudioSheet, mapping: Partial<Record<StudioFieldId, number>>): FieldOption[] {
  const options: FieldOption[] = [];
  for (const id of FIELD_IDS) {
    const idx = mapping[id];
    if (idx !== undefined && sheet.headers[idx]) {
      options.push({ label: `${STUDIO_FIELD_BY_ID[id]?.label ?? id} — ${sheet.headers[idx]}`, index: idx });
    }
  }
  // fall back to raw headers if nothing recognized
  if (options.length === 0) {
    sheet.headers.forEach((h, i) => options.push({ label: h, index: i }));
  }
  return options;
}

export const ComparisonPanel: React.FC<ComparisonPanelProps> = ({ masterSheet }) => {
  const [first, setFirst] = useState<ReturnType<typeof buildStudioSheet> | null>(null);
  const [second, setSecond] = useState<ReturnType<typeof buildStudioSheet> | null>(null);
  const [firstField, setFirstField] = useState<number | ''>('');
  const [secondField, setSecondField] = useState<number | ''>('');
  const [duplicateScope, setDuplicateScope] = useState<'across-files' | 'within-each' | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'both' | 'only-first' | 'only-second' | 'duplicate'>('all');
  const [showMapping, setShowMapping] = useState(false);
  const [firstMapping, setFirstMapping] = useState<Partial<Record<StudioFieldId, number>>>({});
  const [secondMapping, setSecondMapping] = useState<Partial<Record<StudioFieldId, number>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [showDuplicateRows, setShowDuplicateRows] = useState(false);

  const loadFile = async (file: File, which: 'first' | 'second') => {
    setBusy(which);
    setNotice(null);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) throw new Error('فایل خالی است.');
      const parsed = buildStudioSheet(file.name, rows);
      if (parsed.sheet.rows.length === 0) throw new Error('ردیف داده‌ای پیدا نشد.');
      const options = fieldsFromSheet(parsed.sheet, parsed.mapping);
      if (which === 'first') {
        setFirst(parsed);
        setFirstMapping(parsed.mapping);
        setFirstField(options[0]?.index ?? parsed.sheet.headers.length > 0 ? 0 : '');
      } else {
        setSecond(parsed);
        setSecondMapping(parsed.mapping);
        setSecondField(options[0]?.index ?? 0);
      }
      setNotice({
        type: 'ok',
        text: `فایل ${which === 'first' ? 'اول' : 'دوم'} خوانده شد: ${toPersianDigits(parsed.sheet.rows.length)} ردیف — ستون کلید مقایسه را انتخاب کنید.`,
      });
    } catch (error) {
      setNotice({ type: 'error', text: `خواندن فایل ناموفق بود: ${String(error)}` });
    } finally {
      setBusy(null);
    }
  };

  const firstOptions = first ? fieldsFromSheet(first.sheet, firstMapping) : [];
  const secondOptions = second ? fieldsFromSheet(second.sheet, secondMapping) : [];

  const result: CompareResult | null = useMemo(() => {
    if (!first || !second) return null;
    if (firstField === '' || secondField === '') return null;
    return compareSheets(first.sheet, second.sheet, {
      firstFields: [{ index: Number(firstField), label: first.sheet.headers[Number(firstField)] ?? 'ستون اول' }],
      secondFields: [{ index: Number(secondField), label: second.sheet.headers[Number(secondField)] ?? 'ستون دوم' }],
      duplicateScope,
      ignoreEmpty: true,
    });
  }, [first, second, firstField, secondField, duplicateScope]);

  const visibleRows = useMemo(() => {
    if (!result) return [];
    if (statusFilter === 'duplicate') {
      return result.rows
        .flatMap((row) => {
          const out: Array<{ type: string; key: string; file1: string; file2: string; note: string }> = [];
          row.extraFirst.forEach((r) => out.push({ type: 'تکرار در فایل اول', key: row.key, file1: `ردیف ${toPersianDigits(r.rowNumber)}`, file2: row.second ? `ردیف ${toPersianDigits(row.second.rowNumber)}` : '—', note: r.cells.join(' | ') }));
          row.extraSecond.forEach((r) => out.push({ type: 'تکرار در فایل دوم', key: row.key, file1: row.first ? `ردیف ${toPersianDigits(row.first.rowNumber)}` : '—', file2: `ردیف ${toPersianDigits(r.rowNumber)}`, note: r.cells.join(' | ') }));
          if (row.extraFirst.length === 0 && row.extraSecond.length === 0) return out;
          return out;
        })
        .filter((r) => r.type);
    }
    const filtered =
      statusFilter === 'all' ? result.rows : result.rows.filter((r) => r.status === statusFilter);
    return filtered.map((row) => ({
      type:
        row.status === 'both'
          ? 'مشترک'
          : row.status === 'only-first'
            ? 'فقط فایل اول'
            : row.status === 'only-second'
              ? 'فقط فایل دوم'
              : 'تکراری',
      key: row.key,
      file1: row.first
        ? `ردیف ${toPersianDigits(row.first.rowNumber)}${row.occurrencesFirst > 1 ? ` (${toPersianDigits(row.occurrencesFirst)} بار)` : ''}`
        : '—',
      file2: row.second
        ? `ردیف ${toPersianDigits(row.second.rowNumber)}${row.occurrencesSecond > 1 ? ` (${toPersianDigits(row.occurrencesSecond)} بار)` : ''}`
        : '—',
      note: row.first?.cells.join(' | ') ?? row.second?.cells.join(' | ') ?? '',
    }));
  }, [result, statusFilter]);

  const handleExport = () => {
    if (!first || !second || !result || firstField === '' || secondField === '') {
      setNotice({ type: 'error', text: 'ابتدا دو فایل و ستون کلید مقایسه را انتخاب کنید.' });
      return;
    }
    try {
      const bytes = buildComparisonWorkbook(first.sheet, second.sheet, result, {
        title: 'گزارش مقایسه دو فایل اکسل',
        firstFileName: first.sheet.fileName,
        secondFileName: second.sheet.fileName,
        keyLabel: result.keyLabel,
        duplicateScopeLabel:
          duplicateScope === 'all'
            ? 'هم در فایل‌ها و هم بین فایل‌ها'
            : duplicateScope === 'within-each'
              ? 'فقط داخل هر فایل'
              : 'فقط بین دو فایل',
      });
      downloadXlsx(bytes, `مقایسه-${first.sheet.fileName}-و-${second.sheet.fileName}`.replace(/\.(xlsx|csv)$/gi, '') + '.xlsx');
      setNotice({
        type: 'ok',
        text: 'گزارش مقایسه ساخته شد. کاربرگ‌های مشترک، فقط فایل اول، فقط فایل دوم و تکراری‌ها به‌همراه خلاصه فرمولی در فایل اکسل قرار گرفت.',
      });
    } catch (error) {
      setNotice({ type: 'error', text: `خطا در ساخت فایل: ${String(error)}` });
    }
  };

  const loadMasterAsFirst = () => {
    const options = fieldsFromSheet(masterSheet, Object.fromEntries(
      masterSheet.headers.map((h, i) => {
        const found = Object.entries(STUDIO_FIELD_BY_ID).find(([, def]) => def.label === h);
        return found ? [found[0], i] : [];
      })
    ) as Partial<Record<StudioFieldId, number>>);
    setFirst({ sheet: masterSheet, headerRowIndex: 0, mapping: {} });
    setFirstMapping({});
    setFirstField(options[0]?.index ?? 0);
    setNotice({ type: 'ok', text: `پایگاه جامع پرسنل (${toPersianDigits(masterSheet.rows.length)} ردیف) به‌عنوان فایل اول بارگذاری شد.` });
  };

  const addSheetToMaster = () => {
    if (!first) return;
    const result2 = personsFromSheet(first.sheet, firstMapping);
    if (result2.persons.length === 0) {
      setNotice({ type: 'error', text: 'ستون نام شناسایی نشد؛ از «تنظیم ستون‌ها» استفاده کنید.' });
      return;
    }
    setNotice({
      type: 'warn',
      text: `${toPersianDigits(result2.persons.length)} پرونده آماده افزودن به پایگاه است — از تب «پایگاه جامع پرسنل» و دکمه «ورود از اکسل» استفاده کنید.`,
    });
  };

  return (
    <div className="space-y-4">
      <Card
        title="مقایسه دو فایل اکسل"
        subtitle="دو فایل را بارگذاری کنید، ستون کلید (مثلاً نام یا شماره حساب) را انتخاب کنید؛ مشترک‌ها، اختلاف‌ها و تکراری‌ها جدا می‌شوند."
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const { first: f, second: s } = buildComparisonSampleWorkbooks();
                downloadXlsx(f, 'نمونه-فایل-اول.xlsx');
                downloadXlsx(s, 'نمونه-فایل-دوم.xlsx');
                setNotice({
                  type: 'ok',
                  text: 'دو فایل نمونه دانلود شد؛ آن‌ها را در همین بخش بارگذاری کنید تا مقایسه را ببینید.',
                });
              }}
            >
              <FileSpreadsheet className="w-3 h-3" aria-hidden="true" /> دانلود فایل‌های نمونه
            </Button>
            <Button size="sm" variant="ghost" onClick={loadMasterAsFirst}>
              <Sparkles className="w-3 h-3" aria-hidden="true" /> استفاده از پایگاه پرسنل به‌عنوان فایل اول
            </Button>
          </>
        }
      >
        <div className="grid md:grid-cols-2 gap-3">
          <div className="space-y-2">
            <FileDropZone
              label="فایل اکسل اول"
              fileName={first?.sheet.fileName}
              rowCount={first?.sheet.rows.length}
              tone="teal"
              onFile={(file) => void loadFile(file, 'first')}
              onClear={() => setFirst(null)}
              hint="xlsx / xls / csv"
            />
            {first && (
              <>
                <Field label="ستون کلید مقایسه در فایل اول">
                  <select
                    className={inputClass}
                    value={firstField}
                    onChange={(e) => setFirstField(e.target.value === '' ? '' : Number(e.target.value))}
                  >
                    <option value="">— انتخاب ستون —</option>
                    {firstOptions.map((opt) => (
                      <option key={opt.index} value={opt.index}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <button
                  type="button"
                  className="text-[11px] text-teal-800 underline"
                  onClick={() => setShowMapping((v) => !v)}
                >
                  {showMapping ? 'بستن تنظیم ستون‌ها' : 'تنظیم ستون‌ها'}
                </button>
              </>
            )}
          </div>
          <div className="space-y-2">
            <FileDropZone
              label="فایل اکسل دوم"
              fileName={second?.sheet.fileName}
              rowCount={second?.sheet.rows.length}
              tone="slate"
              onFile={(file) => void loadFile(file, 'second')}
              onClear={() => setSecond(null)}
              hint="xlsx / xls / csv"
            />
            {second && (
              <Field label="ستون کلید مقایسه در فایل دوم">
                <select
                  className={inputClass}
                  value={secondField}
                  onChange={(e) => setSecondField(e.target.value === '' ? '' : Number(e.target.value))}
                >
                  <option value="">— انتخاب ستون —</option>
                  {secondOptions.map((opt) => (
                    <option key={opt.index} value={opt.index}>{opt.label}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        </div>

        {showMapping && first && (
          <div className="mt-3 border-t border-slate-200 pt-3">
            <MappingEditor sheet={first.sheet} mapping={firstMapping} onChange={setFirstMapping} compact />
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="روش تشخیص تکرار">
            <select
              className={inputClass}
              value={duplicateScope}
              onChange={(e) => setDuplicateScope(e.target.value as 'across-files' | 'within-each' | 'all')}
            >
              <option value="all">داخل هر فایل و بین دو فایل</option>
              <option value="within-each">فقط تکرار داخل هر فایل</option>
              <option value="across-files">فقط ردیف‌های مشترک بین دو فایل</option>
            </select>
          </Field>
          <Button variant="primary" onClick={handleExport} disabled={!result || result.rows.length === 0}>
            <Download className="w-3 h-3" aria-hidden="true" /> ساخت گزارش اکسل
          </Button>
          <Button onClick={addSheetToMaster}>
            <Upload className="w-3 h-3" aria-hidden="true" /> آماده‌سازی ورود به پایگاه
          </Button>
          {busy && <span className="text-[11px] text-slate-500">در حال خواندن فایل...</span>}
        </div>
      </Card>

      {notice && <Notice type={notice.type}>{notice.text}</Notice>}

      {result && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
            <Metric label="ردیف‌های فایل اول" value={result.summary.firstRows} tone="slate" />
            <Metric label="ردیف‌های فایل دوم" value={result.summary.secondRows} tone="slate" />
            <Metric label="مشترک" value={result.summary.matched} tone="ok" />
            <Metric label="فقط فایل اول" value={result.summary.onlyFirst} tone="amber" />
            <Metric label="فقط فایل دوم" value={result.summary.onlySecond} tone="rose" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Metric label="تکرار در فایل اول" value={result.summary.duplicatesFirst} tone="amber" />
            <Metric label="تکرار در فایل دوم" value={result.summary.duplicatesSecond} tone="amber" />
            <Metric
              label="کلیدهای تکراری"
              value={result.rows.filter((r) => r.occurrencesFirst > 1 || r.occurrencesSecond > 1).length}
              tone="rose"
            />
            <Metric label="کلیدهای یکتا" value={result.rows.length} tone="teal" />
          </div>

          <Card
            title="پیش‌نمایش نتیجه مقایسه"
            subtitle={`کلید مقایسه: ${result.keyLabel} — با انتخاب هر فیلتر فقط همان دسته نمایش داده می‌شود.`}
            actions={
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['all', 'همه'],
                    ['both', 'مشترک'],
                    ['only-first', 'فقط اول'],
                    ['only-second', 'فقط دوم'],
                    ['duplicate', 'تکراری‌ها'],
                  ] as const
                ).map(([id, label]) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={statusFilter === id ? 'primary' : 'secondary'}
                    onClick={() => setStatusFilter(id)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            }
          >
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead className="sticky top-0 bg-slate-100 z-10">
                  <tr className="text-slate-600">
                    <th className="p-1.5 border border-slate-200 text-right">وضعیت</th>
                    <th className="p-1.5 border border-slate-200 text-right">کلید مقایسه</th>
                    <th className="p-1.5 border border-slate-200 text-center">فایل اول</th>
                    <th className="p-1.5 border border-slate-200 text-center">فایل دوم</th>
                    <th className="p-1.5 border border-slate-200 text-right">محتوای ردیف</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-slate-500">ردیفی برای این فیلتر نیست.</td>
                    </tr>
                  )}
                  {visibleRows.slice(0, 500).map((row, idx) => (
                    <tr
                      key={idx}
                      className={
                        row.type === 'مشترک'
                          ? 'bg-emerald-50/50'
                          : row.type.includes('فایل دوم')
                            ? 'bg-rose-50/40'
                            : row.type.includes('فایل اول')
                              ? 'bg-amber-50/40'
                              : row.type.includes('تکرار')
                                ? 'bg-violet-50/40'
                                : ''
                      }
                    >
                      <td className="p-1 border border-slate-200 whitespace-nowrap">{row.type}</td>
                      <td className="p-1 border border-slate-200 font-mono-num">{row.key}</td>
                      <td className="p-1 border border-slate-200 text-center">{row.file1}</td>
                      <td className="p-1 border border-slate-200 text-center">{row.file2}</td>
                      <td className="p-1 border border-slate-200 text-[10px] text-slate-600 truncate max-w-[420px]" title={row.note}>{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleRows.length > 500 && (
              <div className="text-[10px] text-slate-500 mt-1">
                نمایش {toPersianDigits(500)} ردیف از {toPersianDigits(visibleRows.length)} — فایل اکسل کامل شامل همه ردیف‌ها است.
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Field label="نمایش فیلدهای خام">
                <Button size="sm" variant="ghost" onClick={() => setShowDuplicateRows((v) => !v)}>
                  <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                  {showDuplicateRows ? 'بستن جزئیات' : 'جزئیات'}
                </Button>
              </Field>
              {showDuplicateRows && result.rows.slice(0, 20).map((r) => (
                <div key={r.key} className="text-[10px] text-slate-600 border border-slate-200 rounded p-1">
                  <b>{r.key}</b>: فایل اول {r.occurrencesFirst} — فایل دوم {r.occurrencesSecond}
                </div>
              ))}
            </div>
          </Card>

          <Card title="چه چیزی در فایل اکسل خروجی هست؟" tone="teal">
            <ul className="text-[11px] text-slate-700 space-y-1 list-disc pr-4">
              <li>کاربرگ «خلاصه» شامل آمار فرمولی (COUNTA و SUM) و نتیجه متنی خودکار.</li>
              <li>کاربرگ «مشترک»، «فقط فایل اول»، «فقط فایل دوم» و «تکراری‌ها» با تمام ستون‌های هر دو فایل و شماره ردیف اصلی.</li>
              <li>قالب‌بندی شرطی Duplicate Values روی کلید مقایسه و ردیف‌های رنگی برای تشخیص سریع.</li>
              <li>ستون‌های فرمولی تعداد در فایل اول/دوم و پرچم تکرار برای محاسبه‌های بعدی.</li>
            </ul>
          </Card>
        </>
      )}

      {!result && (
        <Card title="مثال کاربرد" tone="amber">
          <div className="text-[11px] text-slate-700 leading-relaxed space-y-1">
            <p>• مقایسه دو لیست پرسنل و استخراج نام‌های تکراری یا جاافتاده.</p>
            <p>• مقایسه دو فایل شماره حساب برای پیدا کردن حساب‌های تکراری یا اختلافی.</p>
            <p>• تفکیک ردیف‌هایی که فقط در فایل بانک هستند یا فقط در فایل حقوق.</p>
          </div>
        </Card>
      )}
    </div>
  );
};

const Metric: React.FC<{ label: string; value: number; tone: 'slate' | 'ok' | 'amber' | 'rose' | 'teal' }> = ({
  label,
  value,
  tone,
}) => {
  const toneClass = {
    slate: 'border-slate-200 bg-white text-slate-800',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    teal: 'border-teal-200 bg-teal-50 text-teal-800',
  }[tone];
  return (
    <div className={`border rounded-md p-2 ${toneClass}`}>
      <div className="text-[10px] font-medium opacity-75">{label}</div>
      <div className="text-lg font-bold font-mono-num tabular-nums">{toPersianDigits(value)}</div>
    </div>
  );
};

export { formatMoney };
