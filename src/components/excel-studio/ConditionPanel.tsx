import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Download,
  Filter,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { formatMoney, toPersianDigits } from '../../utils/payroll';
import {
  STUDIO_FIELD_BY_ID,
  type StudioFieldId,
  type StudioSheet,
} from '../../utils/excelStudioModel';
import { STUDIO_FIELDS, emptyMasterPerson } from '../../utils/excelStudioModel';
import { buildStudioSheet, normalizeHeader } from '../../utils/excelStudioImport';
import { buildConditionalReportWorkbook, OPERATOR_LABELS, type ConditionRule, type StudioOperator } from '../../utils/excelStudioExport';
import { runQuery, describeRule, isNumericOperator, MASTER_SHEET_MAPPING } from '../../utils/excelStudioRules';
import { downloadXlsx } from '../../utils/xlsxWorkbook';
import { parseSpreadsheetFile } from '../../utils/xlsxImport';
import { Button, Card, Field, FileDropZone, MappingEditor, Notice, inputClass } from './shared';
import { fieldOptionsForSheet } from './DuplicatesSplitPanel';

interface ConditionPanelProps {
  masterSheet: StudioSheet;
}

interface Preset {
  id: string;
  title: string;
  description: string;
  rules: Array<{ fieldId: StudioFieldId; operator: StudioOperator; value: string }>;
}

const PRESETS: Preset[] = [
  {
    id: 'non-empty-account',
    title: 'پرسنلی که شماره حساب ملی دارند',
    description: 'فیلتر پرسنلی که ستون شماره حساب ملی آن‌ها خالی نیست',
    rules: [{ fieldId: 'accountNational', operator: 'notEmpty', value: '' }],
  },
  {
    id: 'missing-accounts',
    title: 'پرسنل بدون شماره حساب ملی',
    description: 'پرسنلی که شماره حساب ملی ثبت نکرده‌اند',
    rules: [{ fieldId: 'accountNational', operator: 'empty', value: '' }],
  },
  {
    id: 'active-managers',
    title: 'مدیران فعال',
    description: 'نوع شغل برابر مدیر و وضعیت فعال',
    rules: [
      { fieldId: 'jobType', operator: 'contains', value: 'مدیر' },
      { fieldId: 'isActive', operator: 'equals', value: 'فعال' },
    ],
  },
  {
    id: 'tehran-only',
    title: 'فقط ساکن/شاغل تهران',
    description: 'محل خدمت شامل کلمه تهران',
    rules: [{ fieldId: 'workLocation', operator: 'contains', value: 'تهران' }],
  },
];

export const ConditionPanel: React.FC<ConditionPanelProps> = ({ masterSheet }) => {
  const [source, setSource] = useState<'master' | 'file'>('master');
  const [uploaded, setUploaded] = useState<ReturnType<typeof buildStudioSheet> | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<StudioFieldId, number>>>({});
  const [showMapping, setShowMapping] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [rules, setRules] = useState<ConditionRule[]>([
    {
      id: 'rule-1',
      fieldId: 'jobType',
      operator: 'contains',
      value: '',
      join: 'and',
    },
  ]);
  const [numericFieldId, setNumericFieldId] = useState<StudioFieldId | ''>('');
  const [groupFieldId, setGroupFieldId] = useState<StudioFieldId | ''>('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const sheet = source === 'master' ? masterSheet : uploaded?.sheet ?? null;
  const mappingEntries = source === 'master' ? masterMappingFromHeaders(masterSheet) : mappingEntriesFromMapping(mapping, uploaded?.sheet);

  const availableFields = useMemo(() => {
    if (!sheet) return [] as Array<{ id: StudioFieldId; label: string; index: number }>;
    const list: Array<{ id: StudioFieldId; label: string; index: number }> = [];
    for (const field of STUDIO_FIELDS) {
      const entry = mappingEntries.find((m) => m.fieldId === field.id);
      if (entry) list.push({ id: field.id, label: `${field.label} — ${entry.label}`, index: entry.index });
    }
    if (list.length === 0) {
      sheet.headers.forEach((h, i) => list.push({ id: `col${i}` as StudioFieldId, label: h, index: i }));
    }
    return list;
  }, [sheet, mappingEntries]);

  const result = useMemo(() => {
    if (!sheet) return null;
    const activeRules = rules.filter((r) => r.fieldId && availableFields.some((f) => f.id === r.fieldId));
    if (activeRules.length === 0) return null;
    return runQuery(sheet, {
      rules: activeRules,
      mapping: mappingEntries,
      numericFieldId: availableFields.some((f) => f.id === numericFieldId) ? numericFieldId : '',
      groupFieldId: availableFields.some((f) => f.id === groupFieldId) ? groupFieldId : '',
    });
  }, [sheet, rules, mappingEntries, numericFieldId, groupFieldId, availableFields]);

  const loadFile = async (file: File) => {
    setBusy(true);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) throw new Error('فایل خالی است.');
      const parsed = buildStudioSheet(file.name, rows);
      setUploaded(parsed);
      setMapping(parsed.mapping);
      setSource('file');
      setNotice({ type: 'ok', text: `فایل خوانده شد: ${toPersianDigits(parsed.sheet.rows.length)} ردیف.` });
    } catch (error) {
      setNotice({ type: 'error', text: `خواندن فایل ناموفق بود: ${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const applyPreset = (preset: Preset) => {
    setRules(
      preset.rules.map((rule, idx) => ({
        id: `rule-${Date.now()}-${idx}`,
        fieldId: rule.fieldId,
        operator: rule.operator,
        value: rule.value,
        join: 'and',
      }))
    );
    setQueryText(preset.description);
    setNotice({ type: 'ok', text: `الگوی «${preset.title}» اعمال شد.` });
  };

  /** Very light natural-language helper: picks a field/operator from typed text. */
  const parseQueryText = () => {
    const text = normalizeHeader(queryText);
    if (!text) {
      setNotice({ type: 'warn', text: 'ابتدا شرط خود را بنویسید، مثلاً «نوع شغل مدیر و محل خدمت تهران».' });
      return;
    }
    const found: ConditionRule[] = [];
    const candidates: Array<[StudioFieldId, string[]]> = [
      ['jobType', ['نوع شغل', 'شغل']],
      ['jobTitle', ['سمت', 'عنوان شغلی']],
      ['workLocation', ['محل خدمت', 'محل کار']],
      ['department', ['واحد', 'دپارتمان']],
      ['employmentType', ['نوع قرارداد', 'نوع همکاری', 'قرارداد']],
      ['nationalId', ['کد ملی']],
      ['accountNational', ['حساب ملی']],
      ['accountJamjam', ['جام جم']],
      ['accountSoroush', ['سروش']],
      ['isActive', ['فعال', 'غیرفعال']],
    ];
    for (const [fieldId, keywords] of candidates) {
      const keyword = keywords.find((k) => text.includes(normalizeHeader(k)));
      if (!keyword) continue;
      if (fieldId === 'isActive') {
        found.push({ id: `rule-${found.length}`, fieldId, operator: 'equals', value: text.includes('غیرفعال') ? 'غیرفعال' : 'فعال', join: 'and' });
        continue;
      }
      // take the word after the keyword as the value
      const rawOriginal = queryText;
      const idx = rawOriginal.indexOf(keyword);
      if (idx === -1) continue;
      const rest = rawOriginal.slice(idx + keyword.length).replace(/[=:：]/g, ' ').trim();
      const value = rest.split(/\s+(?:و|یا|,|،)\s+/)[0]?.split(' ').slice(0, 2).join(' ').trim();
      if (!value) continue;
      found.push({
        id: `rule-${found.length}`,
        fieldId,
        operator: text.includes('نباشد') || text.includes('نیست') ? 'notEquals' : 'contains',
        value,
        join: 'and',
      });
    }
    if (found.length === 0) {
      // fall back to a full-text search across the name column
      found.push({ id: 'rule-fallback', fieldId: 'fullName', operator: 'contains', value: queryText.trim(), join: 'and' });
    }
    setRules(found);
    setNotice({ type: 'ok', text: `${toPersianDigits(found.length)} شرط از متن شما استخراج شد.` });
  };

  const handleExport = () => {
    if (!sheet || !result) {
      setNotice({ type: 'error', text: 'ابتدا شرط را تعریف کنید تا نتیجه‌ای برای گزارش وجود داشته باشد.' });
      return;
    }
    try {
      const description =
        queryText.trim() ||
        rules
          .filter((r) => r.fieldId)
          .map((r) => describeRule(r))
          .join(' و ');
      const numericIndex = result.numericColumn?.index;
      const rows = result.matched.map((row) =>
        sheet.headers.map((_, idx) => row.cells[idx] ?? '')
      );
      const summary = [
        { label: 'تعداد ردیف‌های مطابق شرط', value: result.total },
        { label: 'کل ردیف‌های بررسی‌شده', value: result.totalRows },
        {
          label: 'درصد مطابقت',
          value: result.totalRows > 0 ? Math.round((result.total / result.totalRows) * 100) : 0,
        },
        ...(result.numericColumn
          ? [
              { label: `جمع ستون ${result.numericColumn.label}`, value: Math.round(result.sum) },
              { label: `میانگین ستون ${result.numericColumn.label}`, value: Math.round(result.average) },
              { label: `کمینه ${result.numericColumn.label}`, value: Math.round(result.min) },
              { label: `بیشینه ${result.numericColumn.label}`, value: Math.round(result.max) },
            ]
          : []),
        { label: 'تعداد گروه‌ها', value: result.groups.length },
      ];
      const bytes = buildConditionalReportWorkbook({
        title: 'گزارش شرطی پرسنل',
        subtitle: `${toPersianDigits(result.total)} ردیف مطابق شرط از ${toPersianDigits(result.totalRows)} ردیف`,
        description,
        rules: rules.filter((r) => r.fieldId),
        headers: sheet.headers,
        fieldLabels: [result.numericColumn?.label ?? ''],
        rows,
        summary,
      });
      downloadXlsx(bytes, 'گزارش-شرطی.xlsx');
      setNotice({
        type: 'ok',
        text: `گزارش نهایی با ${toPersianDigits(result.total)} ردیف و صفحه «کادر شرط» ساخته شد.`,
      });
      if (numericIndex === undefined) {
        // no numeric column chosen — nothing else to do
      }
    } catch (error) {
      setNotice({ type: 'error', text: `خطا در ساخت فایل: ${String(error)}` });
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="کادر شرط — بگویید چه می‌خواهید"
        subtitle="شرط خود را با جمله یا با انتخاب فیلد و عملگر بنویسید؛ سیستم داده‌ها را فیلتر می‌کند و گزارش نهایی می‌سازد."
        tone="teal"
      >
        <div className="space-y-3">
          <Field label="شرط خود را به زبان ساده بنویسید">
            <textarea
              className={`${inputClass} min-h-[70px] leading-relaxed`}
              placeholder="مثال: نوع شغل کارشناس و محل خدمت تهران — یا: کد ملی خالی نباشد و شماره حساب جام جم داشته باشد"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="primary" onClick={parseQueryText}>
              <Wand2 className="w-3 h-3" aria-hidden="true" /> تبدیل متن به شرط
            </Button>
            {PRESETS.map((preset) => (
              <Button key={preset.id} size="sm" variant="ghost" onClick={() => applyPreset(preset)} title={preset.description}>
                {preset.title}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <Card
        title="شرط‌های ساختاریافته"
        subtitle="هر تعداد شرط با اتصال «و / یا» بسازید. فیلدهای متنی با شامل/برابر و فیلدهای عددی با بزرگ‌تر/کمتر کار می‌کنند."
        actions={
          <Button
            size="sm"
            onClick={() =>
              setRules((prev) => [
                ...prev,
                { id: `rule-${Date.now()}`, fieldId: availableFields[0]?.id ?? 'fullName', operator: 'contains', value: '', join: 'and' },
              ])
            }
          >
            <Plus className="w-3 h-3" aria-hidden="true" /> افزودن شرط
          </Button>
        }
      >
        <div className="space-y-2">
          {rules.map((rule, idx) => (
            <div key={rule.id} className="grid gap-1.5 sm:grid-cols-[1.6fr_1fr_1.4fr_0.8fr_auto] items-end border border-slate-200 rounded-md p-2 bg-white">
              <Field label={idx === 0 ? 'فیلد' : `فیلد شرط ${toPersianDigits(idx + 1)}`}>
                <select
                  className={inputClass}
                  value={rule.fieldId}
                  onChange={(e) =>
                    setRules((prev) =>
                      prev.map((r) => (r.id === rule.id ? { ...r, fieldId: e.target.value as StudioFieldId } : r))
                    )
                  }
                >
                  {availableFields.map((field) => (
                    <option key={field.id} value={field.id}>{field.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="عملگر">
                <select
                  className={inputClass}
                  value={rule.operator}
                  onChange={(e) =>
                    setRules((prev) =>
                      prev.map((r) => (r.id === rule.id ? { ...r, operator: e.target.value as StudioOperator } : r))
                    )
                  }
                >
                  {(Object.keys(OPERATOR_LABELS) as StudioOperator[]).map((op) => (
                    <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
                  ))}
                </select>
              </Field>
              <Field label="مقدار">
                <input
                  className={inputClass}
                  value={rule.value}
                  disabled={rule.operator === 'empty' || rule.operator === 'notEmpty'}
                  placeholder={rule.operator === 'empty' || rule.operator === 'notEmpty' ? '—' : isNumericOperator(rule.operator) ? 'مثلا 5000000' : 'مثلا تهران'}
                  onChange={(e) =>
                    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, value: e.target.value } : r)))
                  }
                />
              </Field>
              <Field label="اتصال">
                <select
                  className={inputClass}
                  value={rule.join ?? 'and'}
                  disabled={idx === 0}
                  onChange={(e) =>
                    setRules((prev) =>
                      prev.map((r) => (r.id === rule.id ? { ...r, join: e.target.value as 'and' | 'or' } : r))
                    )
                  }
                >
                  <option value="and">و</option>
                  <option value="or">یا</option>
                </select>
              </Field>
              <Button
                size="sm"
                variant="danger"
                onClick={() => setRules((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== rule.id) : prev))}
                aria-label="حذف شرط"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>

        <div className="mt-3 grid sm:grid-cols-2 gap-2">
          <Field label="ستون عددی برای جمع/میانگین (اختیاری)" hint="اگر فایل شما ستون مبلغ دارد، اینجا انتخاب کنید">
            <select
              className={inputClass}
              value={numericFieldId}
              onChange={(e) => setNumericFieldId(e.target.value as StudioFieldId | '')}
            >
              <option value="">— بدون محاسبه عددی —</option>
              {availableFields.map((field) => (
                <option key={field.id} value={field.id}>{field.label}</option>
              ))}
            </select>
          </Field>
          <Field label="گروه‌بندی گزارش بر اساس" hint="مثلاً نوع شغل یا محل خدمت">
            <select
              className={inputClass}
              value={groupFieldId}
              onChange={(e) => setGroupFieldId(e.target.value as StudioFieldId | '')}
            >
              <option value="">— بدون گروه‌بندی —</option>
              {availableFields.map((field) => (
                <option key={field.id} value={field.id}>{field.label}</option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="منبع داده" subtitle="از پایگاه جامع پرسنل یا از یک فایل اکسل دلخواه استفاده کنید.">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={source === 'master' ? 'primary' : 'secondary'} onClick={() => setSource('master')}>
            <Sparkles className="w-3 h-3" aria-hidden="true" /> پایگاه جامع پرسنل ({toPersianDigits(masterSheet.rows.length)} ردیف)
          </Button>
          <Button size="sm" variant={source === 'file' ? 'primary' : 'secondary'} onClick={() => setSource('file')}>
            <Filter className="w-3 h-3" aria-hidden="true" /> فایل آپلودشده
          </Button>
        </div>
        {source === 'file' && (
          <div className="mt-2">
            <FileDropZone
              label="فایل اکسل برای اعمال شرط"
              fileName={uploaded?.sheet.fileName}
              rowCount={uploaded?.sheet.rows.length}
              onFile={(file) => void loadFile(file)}
              onClear={() => setUploaded(null)}
              hint="پس از آپلود، تطبیق ستون‌ها را بررسی کنید"
            />
            {uploaded && (
              <>
                <button
                  type="button"
                  className="mt-1.5 text-[11px] text-teal-800 underline"
                  onClick={() => setShowMapping((v) => !v)}
                >
                  {showMapping ? 'بستن تنظیم ستون‌ها' : 'تنظیم ستون‌ها'}
                </button>
                {showMapping && (
                  <div className="mt-2 border-t border-slate-200 pt-3">
                    <MappingEditor sheet={uploaded.sheet} mapping={mapping} onChange={setMapping} compact />
                  </div>
                )}
              </>
            )}
            {busy && <div className="text-[11px] text-slate-500 mt-1">در حال خواندن فایل...</div>}
          </div>
        )}
      </Card>

      {notice && <Notice type={notice.type}>{notice.text}</Notice>}

      {result && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Metric label="ردیف‌های مطابق شرط" value={toPersianDigits(result.total)} tone="ok" />
            <Metric label="کل ردیف‌ها" value={toPersianDigits(result.totalRows)} />
            <Metric
              label="درصد مطابقت"
              value={`${toPersianDigits(Math.round((result.total / Math.max(1, result.totalRows)) * 100))}٪`}
              tone="teal"
            />
            {result.numericColumn ? (
              <Metric label={`جمع ${result.numericColumn.label}`} value={formatMoney(result.sum)} tone="amber" />
            ) : (
              <Metric label="گروه‌ها" value={toPersianDigits(result.groups.length)} tone="amber" />
            )}
          </div>

          {result.ruleStats.length > 0 && (
            <Card title="اثر هر شرط" subtitle="تعداد ردیف‌هایی که هر شرط به‌تنهایی آن را پوشش می‌دهد.">
              <div className="flex flex-wrap gap-1.5">
                {result.ruleStats.map((stat) => (
                  <span key={stat.ruleId} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-[11px] text-slate-700">
                    {stat.label}
                    <b className="font-mono-num">{toPersianDigits(stat.matched)}</b>
                  </span>
                ))}
              </div>
            </Card>
          )}

          {result.groups.length > 0 && (
            <Card
              title={`گزارش تجمیعی بر اساس ${result.groupField?.label ?? ''}`}
              subtitle="مانند فرمول‌های SUMIF/COUNTIF در اکسل — در فایل خروجی هم به‌صورت فرمول محاسبه می‌شود."
            >
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600">
                    <th className="p-1.5 border border-slate-200 text-right">گروه</th>
                    <th className="p-1.5 border border-slate-200 text-center">تعداد</th>
                    <th className="p-1.5 border border-slate-200 text-center">جمع</th>
                    <th className="p-1.5 border border-slate-200 text-center">میانگین</th>
                    <th className="p-1.5 border border-slate-200 text-center">کمینه</th>
                    <th className="p-1.5 border border-slate-200 text-center">بیشینه</th>
                  </tr>
                </thead>
                <tbody>
                  {result.groups.map((group) => (
                    <tr key={group.value} className="hover:bg-slate-50">
                      <td className="p-1 border border-slate-200">{group.value}</td>
                      <td className="p-1 border border-slate-200 text-center font-mono-num">{toPersianDigits(group.count)}</td>
                      <td className="p-1 border border-slate-200 text-center font-mono-num">{formatMoney(group.sum)}</td>
                      <td className="p-1 border border-slate-200 text-center font-mono-num">{formatMoney(group.average)}</td>
                      <td className="p-1 border border-slate-200 text-center font-mono-num">{formatMoney(group.min)}</td>
                      <td className="p-1 border border-slate-200 text-center font-mono-num">{formatMoney(group.max)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <Card
            title={`نتیجه تفصیلی (${toPersianDigits(result.total)} ردیف)`}
            subtitle="این جدول همان چیزی است که در فایل اکسل خروجی نوشته می‌شود."
            actions={
              <Button variant="primary" size="sm" onClick={handleExport}>
                <Download className="w-3 h-3" aria-hidden="true" /> گزارش نهایی اکسل
              </Button>
            }
          >
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-[11px] border-collapse min-w-[700px]">
                <thead className="sticky top-0 bg-slate-100 z-10">
                  <tr className="text-slate-600">
                    <th className="p-1.5 border border-slate-200 text-center w-10">#</th>
                    {sheet?.headers.map((header, i) => (
                      <th key={i} className="p-1.5 border border-slate-200 text-right whitespace-nowrap">{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.matched.slice(0, 300).map((row, idx) => (
                    <tr key={row.rowNumber} className="hover:bg-teal-50/40">
                      <td className="p-1 border border-slate-200 text-center text-slate-400">{toPersianDigits(idx + 1)}</td>
                      {sheet?.headers.map((_, colIdx) => (
                        <td key={colIdx} className="p-1 border border-slate-200 font-mono-num text-[10px]">
                          {row.cells[colIdx] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.matched.length > 300 && (
              <div className="text-[10px] text-slate-500 mt-1">
                نمایش {toPersianDigits(300)} ردیف از {toPersianDigits(result.matched.length)} — فایل اکسل همه ردیف‌ها را دارد.
              </div>
            )}
          </Card>
        </>
      )}

      {!result && (
        <Card title="چطور از این بخش استفاده کنم؟" tone="amber">
          <ol className="text-[11px] text-slate-700 space-y-1 list-decimal pr-4 leading-relaxed">
            <li>در کادر بالا جمله شرط را بنویسید و روی «تبدیل متن به شرط» بزنید، یا یک الگو انتخاب کنید.</li>
            <li>در بخش شرط‌های ساختاریافته می‌توانید شرط را دقیق‌تر کنید (و/یا، بزرگ‌تر/کمتر، خالی/غیرخالی).</li>
            <li>در پایین نتیجه و گزارش تجمیعی را ببینید و «گزارش نهایی اکسل» بگیرید.</li>
            <li>در فایل خروجی، کاربرگ «کادر شرط» توضیح شما را ذخیره می‌کند و همه اعداد با فرمول محاسبه می‌شوند.</li>
          </ol>
        </Card>
      )}
    </div>
  );
};

function mappingEntriesFromMapping(
  mapping: Partial<Record<StudioFieldId, number>>,
  sheet?: StudioSheet
): Array<{ fieldId: StudioFieldId; index: number; label: string }> {
  if (!sheet) return [];
  return (Object.keys(mapping) as StudioFieldId[])
    .map((fieldId) => {
      const index = mapping[fieldId];
      if (index === undefined) return null;
      return {
        fieldId,
        index,
        label: sheet.headers[index] ?? String(index),
      };
    })
    .filter((x): x is { fieldId: StudioFieldId; index: number; label: string } => Boolean(x));
}

function masterMappingFromHeaders(sheet: StudioSheet): Array<{ fieldId: StudioFieldId; index: number; label: string }> {
  return MASTER_SHEET_MAPPING.filter((entry) => entry.index < sheet.headers.length).map((entry) => ({
    ...entry,
    label: sheet.headers[entry.index] ?? entry.label,
  }));
}

const Metric: React.FC<{ label: string; value: string; tone?: 'default' | 'ok' | 'teal' | 'amber' }> = ({
  label,
  value,
  tone = 'default',
}) => {
  const toneClass = {
    default: 'border-slate-200 bg-white text-slate-800',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    teal: 'border-teal-200 bg-teal-50 text-teal-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
  }[tone];
  return (
    <div className={`border rounded-md p-2 ${toneClass}`}>
      <div className="text-[10px] font-medium opacity-75">{label}</div>
      <div className="text-lg font-bold font-mono-num tabular-nums">{value}</div>
    </div>
  );
};

export { emptyMasterPerson, STUDIO_FIELD_BY_ID };
