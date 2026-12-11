import React, { useMemo, useState } from 'react';
import { Copy, Download, Scissors, Sparkles } from 'lucide-react';
import { toPersianDigits } from '../../utils/payroll';
import {
  STUDIO_FIELD_BY_ID,
  findDuplicates,
  splitSheetByColumn,
  type StudioFieldId,
  type StudioSheet,
} from '../../utils/excelStudioModel';
import { buildStudioSheet } from '../../utils/excelStudioImport';
import { buildDuplicatesWorkbook, buildSplitWorkbook } from '../../utils/excelStudioExport';
import { downloadXlsx, downloadCsv } from '../../utils/xlsxWorkbook';
import { parseSpreadsheetFile } from '../../utils/xlsxImport';
import { Button, Card, Field, FileDropZone, MappingEditor, Notice, inputClass } from './shared';

interface DuplicatesSplitPanelProps {
  masterSheet: StudioSheet;
}

type Target = 'file' | 'master';
type Mode = 'duplicates' | 'split';

const SAMPLE_LIMIT = 300;

export function fieldOptionsForSheet(
  sheet: StudioSheet,
  mapping: Partial<Record<StudioFieldId, number>>
): Array<{ label: string; index: number }> {
  const fromMapping = (Object.keys(mapping) as StudioFieldId[])
    .map((id) => {
      const index = mapping[id];
      if (index === undefined) return null;
      return { label: `${STUDIO_FIELD_BY_ID[id]?.label ?? id} — ${sheet.headers[index] ?? ''}`, index };
    })
    .filter((x): x is { label: string; index: number } => Boolean(x));
  if (fromMapping.length > 0) return fromMapping;
  return sheet.headers.map((h, i) => ({ label: h, index: i }));
}

export const DuplicatesSplitPanel: React.FC<DuplicatesSplitPanelProps> = ({ masterSheet }) => {
  const [mode, setMode] = useState<Mode>('duplicates');
  const [target, setTarget] = useState<Target>('file');
  const [uploaded, setUploaded] = useState<ReturnType<typeof buildStudioSheet> | null>(null);
  const [fieldIndex, setFieldIndex] = useState<number | ''>('');
  const [mapping, setMapping] = useState<Partial<Record<StudioFieldId, number>>>({});
  const [showMapping, setShowMapping] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ignoreEmpty, setIgnoreEmpty] = useState(true);

  const sheet = target === 'master' ? masterSheet : uploaded?.sheet ?? null;
  const sheetMapping = target === 'master' ? {} : mapping;
  const options = useMemo(() => (sheet ? fieldOptionsForSheet(sheet, sheetMapping) : []), [sheet, sheetMapping]);

  const activeFieldIndex: number | null =
    fieldIndex === '' ? (options[0]?.index ?? null) : fieldIndex;
  const activeField =
    activeFieldIndex === null
      ? null
      : {
          index: activeFieldIndex,
          label: sheet?.headers[activeFieldIndex] ?? 'ستون',
        };

  const duplicates = useMemo(() => {
    if (!sheet || !activeField || mode !== 'duplicates') return null;
    return findDuplicates(sheet, activeField, ignoreEmpty);
  }, [sheet, activeField, ignoreEmpty, mode]);

  const groups = useMemo(() => {
    if (!sheet || !activeField || mode !== 'split') return null;
    return splitSheetByColumn(sheet, activeField, ignoreEmpty);
  }, [sheet, activeField, ignoreEmpty, mode]);

  const loadFile = async (file: File) => {
    setBusy(true);
    setNotice(null);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) throw new Error('فایل خالی است.');
      const parsed = buildStudioSheet(file.name, rows);
      setUploaded(parsed);
      setMapping(parsed.mapping);
      setFieldIndex('');
      setTarget('file');
      setNotice({
        type: 'ok',
        text: `فایل «${parsed.sheet.fileName}» خوانده شد: ${toPersianDigits(parsed.sheet.rows.length)} ردیف.`,
      });
    } catch (error) {
      setNotice({ type: 'error', text: `خواندن فایل ناموفق بود: ${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    if (!sheet || !activeField) {
      setNotice({ type: 'error', text: 'ابتدا یک فایل و ستون بررسی را انتخاب کنید.' });
      return;
    }
    try {
      if (mode === 'duplicates' && duplicates) {
        if (duplicates.groups.length === 0) {
          setNotice({ type: 'warn', text: 'در این ستون هیچ مقدار تکراری‌ای پیدا نشد.' });
          return;
        }
        const bytes = buildDuplicatesWorkbook(sheet, activeField.label, activeField.index, duplicates.groups, {
          title: 'گزارش استخراج تکراری‌ها',
          subtitle: `ستون ${activeField.label}`,
        });
        downloadXlsx(bytes, `تکراری-${activeField.label}.xlsx`);
        setNotice({
          type: 'ok',
          text: `${toPersianDigits(duplicates.groups.length)} مقدار تکراری و ${toPersianDigits(duplicates.duplicateRowCount)} ردیف اضافه در فایل اکسل ذخیره شد.`,
        });
      } else if (mode === 'split' && groups) {
        if (groups.length === 0) {
          setNotice({ type: 'warn', text: 'داده‌ای برای تفکیک پیدا نشد.' });
          return;
        }
        const bytes = buildSplitWorkbook(sheet, activeField.label, groups, {
          title: 'گزارش تفکیک داده‌ها',
          subtitle: `بر اساس ${activeField.label}`,
        });
        downloadXlsx(bytes, `تفکیک-${activeField.label}.xlsx`);
        setNotice({
          type: 'ok',
          text: `${toPersianDigits(groups.length)} کاربرگ جداگانه برای هر مقدار ساخته شد.`,
        });
      }
    } catch (error) {
      setNotice({ type: 'error', text: `خطا در ساخت فایل: ${String(error)}` });
    }
  };

  const exportCsv = () => {
    if (!sheet || !activeField) return;
    const rows: Array<Array<string | number>> = [sheet.headers];
    if (mode === 'duplicates' && duplicates) {
      for (const group of duplicates.groups) {
        for (const row of group.rows) rows.push(row.cells);
      }
    }
    downloadCsv(rows, `خروجی-${activeField.label}.csv`);
  };

  return (
    <div className="space-y-4">
      <Card
        title="استخراج تکراری‌ها و تفکیک داده‌ها"
        subtitle="روی هر ستون — نام، کد ملی، شماره حساب یا هر ستون دیگر — تکراری‌ها را پیدا کنید یا داده‌ها را به گروه‌های جداگانه تقسیم کنید."
        actions={
          <div className="flex gap-1">
            <Button size="sm" variant={mode === 'duplicates' ? 'primary' : 'secondary'} onClick={() => setMode('duplicates')}>
              <Copy className="w-3 h-3" aria-hidden="true" /> تکراری‌ها
            </Button>
            <Button size="sm" variant={mode === 'split' ? 'primary' : 'secondary'} onClick={() => setMode('split')}>
              <Scissors className="w-3 h-3" aria-hidden="true" /> تفکیک گروه‌ها
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-[11px] text-slate-600">منبع داده:</span>
          <Button size="sm" variant={target === 'file' ? 'primary' : 'secondary'} onClick={() => setTarget('file')}>
            فایل آپلودشده
          </Button>
          <Button size="sm" variant={target === 'master' ? 'primary' : 'secondary'} onClick={() => setTarget('master')}>
            <Sparkles className="w-3 h-3" aria-hidden="true" /> پایگاه جامع پرسنل
          </Button>
        </div>

        {target === 'file' && (
          <div className="mb-3">
            <FileDropZone
              label="فایل اکسل برای بررسی"
              fileName={uploaded?.sheet.fileName}
              rowCount={uploaded?.sheet.rows.length}
              onFile={(file) => void loadFile(file)}
              onClear={() => setUploaded(null)}
              hint="xlsx / xls / csv"
            />
            {uploaded && (
              <button
                type="button"
                className="mt-1.5 text-[11px] text-teal-800 underline"
                onClick={() => setShowMapping((v) => !v)}
              >
                {showMapping ? 'بستن تنظیم ستون‌ها' : 'تنظیم ستون‌ها'}
              </button>
            )}
            {showMapping && uploaded && (
              <div className="mt-2 border-t border-slate-200 pt-3">
                <MappingEditor sheet={uploaded.sheet} mapping={mapping} onChange={setMapping} compact />
              </div>
            )}
          </div>
        )}

        {sheet && options.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="ستون بررسی" className="min-w-[220px]">
              <select
                className={inputClass}
                value={activeFieldIndex}
                onChange={(e) => setFieldIndex(Number(e.target.value))}
              >
                {options.map((opt) => (
                  <option key={opt.index} value={opt.index}>{opt.label}</option>
                ))}
              </select>
            </Field>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-600 pb-1.5">
              <input type="checkbox" checked={ignoreEmpty} onChange={(e) => setIgnoreEmpty(e.target.checked)} />
              نادیده‌گرفتن سلول‌های خالی
            </label>
            <Button variant="primary" onClick={handleExport}>
              <Download className="w-3 h-3" aria-hidden="true" />
              {mode === 'duplicates' ? 'خروجی اکسل تکراری‌ها' : 'خروجی اکسل تفکیک'}
            </Button>
            {mode === 'duplicates' && duplicates && duplicates.groups.length > 0 && (
              <Button onClick={exportCsv}>CSV تکراری‌ها</Button>
            )}
          </div>
        )}

        {busy && <div className="mt-2 text-[11px] text-slate-500">در حال خواندن فایل...</div>}
        {!sheet && target === 'file' && (
          <div className="mt-2 text-[11px] text-slate-500">
            برای شروع فایل را بارگذاری کنید یا از پایگاه جامع پرسنل استفاده کنید.
          </div>
        )}
      </Card>

      {notice && <Notice type={notice.type}>{notice.text}</Notice>}

      {mode === 'duplicates' && duplicates && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Metric label="مقادیر یکتا" value={duplicates.uniqueCount} />
            <Metric label="مقادیر تکراری" value={duplicates.groups.length} tone="rose" />
            <Metric label="ردیف‌های اضافه" value={duplicates.duplicateRowCount} tone="amber" />
          </div>

          <Card
            title={`نمونه مقادیر تکراری ستون «${activeField?.label ?? ''}»`}
            subtitle="هر گروه نشان می‌دهد یک مقدار چند بار و در کدام ردیف‌ها تکرار شده است."
          >
            <div className="space-y-2 max-h-[420px] overflow-auto">
              {duplicates.groups.length === 0 && (
                <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2">
                  هیچ مقدار تکراری‌ای پیدا نشد — داده‌ها یکتا هستند.
                </div>
              )}
              {duplicates.groups.slice(0, SAMPLE_LIMIT).map((group) => (
                <div key={group.value} className="border border-slate-200 rounded-md">
                  <div className="px-2 py-1 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-rose-800 font-mono-num">{group.value}</span>
                    <span className="text-[10px] text-rose-700">{toPersianDigits(group.rows.length)} بار</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.rows.map((row) => (
                      <div key={row.rowNumber} className="px-2 py-1 text-[10px] text-slate-600 flex gap-2">
                        <span className="text-slate-400 whitespace-nowrap">ردیف {toPersianDigits(row.rowNumber)}</span>
                        <span className="truncate" title={row.cells.join(' | ')}>{row.cells.join(' | ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {duplicates.groups.length > SAMPLE_LIMIT && (
              <div className="text-[10px] text-slate-500 mt-1">
                نمایش {toPersianDigits(SAMPLE_LIMIT)} گروه از {toPersianDigits(duplicates.groups.length)}.
              </div>
            )}
          </Card>
        </>
      )}

      {mode === 'split' && groups && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="گروه‌های شناسایی‌شده" value={groups.length} />
            <Metric label="ردیف‌های تفکیک‌شده" value={groups.reduce((s, g) => s + g.rows.length, 0)} tone="teal" />
          </div>
          <Card
            title="گروه‌های تفکیک"
            subtitle="خروجی اکسل برای هر گروه یک کاربرگ جداگانه به همراه کاربرگ فهرست و فرمول COUNTA می‌سازد."
          >
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[420px] overflow-auto">
              {groups.map((group) => (
                <div key={group.value} className="border border-slate-200 rounded-md p-2 bg-slate-50/60">
                  <div className="text-[11px] font-bold text-slate-800 truncate" title={group.value}>
                    {group.value}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {toPersianDigits(group.rows.length)} ردیف — ردیف‌های {toPersianDigits(group.rows[0]?.rowNumber ?? 0)} تا{' '}
                    {toPersianDigits(group.rows[group.rows.length - 1]?.rowNumber ?? 0)}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      <Card title="ساختار فایل خروجی" tone="teal">
        <ul className="text-[11px] text-slate-700 space-y-1 list-disc pr-4">
          <li>کاربرگ راهنما با آمار و توضیح روش کار.</li>
          <li>کاربرگ اصلی با ستون «وضعیت» (اصل / تکرار) و قالب‌بندی شرطی Duplicate Values.</li>
          <li>کاربرگ خلاصه که تعداد تکرار هر مقدار را با COUNTIF محاسبه می‌کند.</li>
          <li>در حالت تفکیک: یک کاربرگ برای هر مقدار + فهرست فرمولی گروه‌ها.</li>
        </ul>
      </Card>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: number; tone?: 'default' | 'rose' | 'amber' | 'teal' }> = ({
  label,
  value,
  tone = 'default',
}) => {
  const toneClass = {
    default: 'border-slate-200 bg-white text-slate-800',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    teal: 'border-teal-200 bg-teal-50 text-teal-800',
  }[tone];
  return (
    <div className={`border rounded-md p-2 ${toneClass}`}>
      <div className="text-[10px] font-medium opacity-75">{label}</div>
      <div className="text-lg font-bold font-mono-num tabular-nums">{toPersianDigits(value)}</div>
    </div>
  );
};
