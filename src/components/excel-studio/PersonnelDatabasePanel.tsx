import React, { useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type { CurrencyUnit, Employee } from '../../types/payroll';
import { formatMoney, toPersianDigits } from '../../utils/payroll';
import {
  ACCOUNT_FIELDS,
  STUDIO_FIELDS,
  type AccountFieldId,
  type MasterPersonnel,
  type StudioFieldId,
} from '../../utils/excelStudioModel';
import {
  buildMasterPersonnelWorkbook,
  buildPersonnelTemplateWorkbook,
} from '../../utils/excelStudioExport';
import {
  buildStudioSheet,
  mergePersons,
  normalizeHeader,
  personsFromSheet,
} from '../../utils/excelStudioImport';
import { downloadXlsx } from '../../utils/xlsxWorkbook';
import { parseSpreadsheetFile } from '../../utils/xlsxImport';
import { Button, Card, Field, FileDropZone, MappingEditor, Notice, PersonEditor, inputClass } from './shared';

interface PersonnelDatabasePanelProps {
  persons: MasterPersonnel[];
  currency: CurrencyUnit;
  employees: Employee[];
  onChange: (next: MasterPersonnel[]) => void;
  onReplaceAll: (next: MasterPersonnel[]) => void;
  onImportIntoPayroll: (persons: MasterPersonnel[]) => void;
}

type SortKey = 'fullName' | 'jobType' | 'nationalId' | 'workLocation' | 'hireDate';
const PAGE_SIZE = 25;

export const PersonnelDatabasePanel: React.FC<PersonnelDatabasePanelProps> = ({
  persons,
  currency,
  employees,
  onChange,
  onReplaceAll,
  onImportIntoPayroll,
}) => {
  const [query, setQuery] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [duplicateOnly, setDuplicateOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('fullName');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<MasterPersonnel | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importStep, setImportStep] = useState<'upload' | 'mapping'>('upload');
  const [importSheet, setImportSheet] = useState<ReturnType<typeof buildStudioSheet> | null>(null);
  const [importMapping, setImportMapping] = useState<Partial<Record<StudioFieldId, number>>>({});
  const [importReplace, setImportReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amountSlots, setAmountSlots] = useState(3);
  const fileRef = useRef<HTMLInputElement>(null);

  const jobTypes = useMemo(
    () => Array.from(new Set(persons.map((p) => p.jobType).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fa')),
    [persons]
  );
  const locations = useMemo(
    () => Array.from(new Set(persons.map((p) => p.workLocation).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fa')),
    [persons]
  );

  const duplicateNationalIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of persons) {
      if (!p.nationalId) continue;
      counts.set(p.nationalId, (counts.get(p.nationalId) ?? 0) + 1);
    }
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k));
  }, [persons]);

  const duplicateAccounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of persons) {
      for (const account of p.accounts) {
        const key = account.number.trim();
        if (!key) continue;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k));
  }, [persons]);

  const filtered = useMemo(() => {
    const q = normalizeHeader(query);
    const list = persons.filter((p) => {
      if (jobFilter && p.jobType !== jobFilter) return false;
      if (locationFilter && p.workLocation !== locationFilter) return false;
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'inactive' && p.isActive) return false;
      if (duplicateOnly) {
        const hasDupNational = p.nationalId && duplicateNationalIds.has(p.nationalId);
        const hasDupAccount = p.accounts.some((a) => a.number && duplicateAccounts.has(a.number));
        if (!hasDupNational && !hasDupAccount) return false;
      }
      if (!q) return true;
      const haystack = normalizeHeader(
        [
          p.fullName,
          p.nationalId,
          p.personnelCode,
          p.jobType,
          p.jobTitle,
          p.department,
          p.workLocation,
          p.mobileNumber,
          ...p.accounts.map((a) => a.number),
        ].join(' ')
      );
      return haystack.includes(q);
    });
    return list.sort((a, b) => {
      const av = String(a[sortKey] ?? '');
      const bv = String(b[sortKey] ?? '');
      const cmp = av.localeCompare(bv, 'fa');
      return sortAsc ? cmp : -cmp;
    });
  }, [persons, query, jobFilter, locationFilter, statusFilter, duplicateOnly, duplicateNationalIds, duplicateAccounts, sortKey, sortAsc]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const stats = useMemo(() => {
    const active = persons.filter((p) => p.isActive).length;
    const withAccount = persons.filter((p) => p.accounts.some((a) => a.number)).length;
    const accounts = persons.reduce((sum, p) => sum + p.accounts.filter((a) => a.number).length, 0);
    const totalAmounts = persons.reduce(
      (sum, p) => sum + p.accounts.reduce((s, a) => s + a.amounts.reduce((x, y) => x + y, 0), 0),
      0
    );
    return { active, withAccount, accounts, totalAmounts };
  }, [persons]);

  const handleExport = () => {
    try {
      const target = selectedIds.size > 0 ? persons.filter((p) => selectedIds.has(p.id)) : filtered;
      const bytes = buildMasterPersonnelWorkbook(target, {
        title: 'پایگاه جامع پرسنل',
        subtitle: 'گزارش کامل مشخصات، شماره حساب‌ها و مبالغ',
        amountSlots,
      });
      downloadXlsx(
        bytes,
        `پایگاه-جامع-پرسنل-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      setNotice({
        type: 'ok',
        text: `فایل اکسل با ${toPersianDigits(target.length)} پرسنل ساخته شد. همه گزارش‌ها، تحلیل شغلی و پرچم تکراری‌ها با فرمول زنده داخل فایل هستند.`,
      });
    } catch (error) {
      setNotice({ type: 'error', text: `خطا در ساخت فایل اکسل: ${String(error)}` });
    }
  };

  const openNew = () => {
    setEditing(null);
    setShowEditor(true);
  };
  const openEdit = (person: MasterPersonnel) => {
    setEditing(person);
    setShowEditor(true);
  };

  const handleSave = (person: MasterPersonnel) => {
    const exists = persons.some((p) => p.id === person.id);
    onChange(exists ? persons.map((p) => (p.id === person.id ? person : p)) : [person, ...persons]);
    setShowEditor(false);
    setEditing(null);
    setNotice({ type: 'ok', text: `پرونده ${person.fullName} ذخیره شد.` });
  };

  const handleDelete = (id: string) => {
    onChange(persons.filter((p) => p.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) throw new Error('فایل خالی است.');
      const parsed = buildStudioSheet(file.name, rows);
      setImportSheet(parsed);
      setImportMapping(parsed.mapping);
      setImportStep('mapping');
    } catch (error) {
      setNotice({ type: 'error', text: `خواندن فایل ناموفق بود: ${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const applyImport = () => {
    if (!importSheet) return;
    const result = personsFromSheet(importSheet.sheet, importMapping);
    if (result.persons.length === 0) {
      setNotice({ type: 'error', text: 'هیچ ردیف معتبری با تطبیق فعلی پیدا نشد. ستون نام را مشخص کنید.' });
      return;
    }
    if (importReplace) {
      onReplaceAll(result.persons);
      setNotice({
        type: 'ok',
        text: `${toPersianDigits(result.persons.length)} پرونده جایگزین کل پایگاه شد.`,
      });
    } else {
      const merged = mergePersons(persons, result.persons);
      onChange(merged.persons);
      setNotice({
        type: 'ok',
        text: `${toPersianDigits(merged.createdCount)} پرونده جدید افزوده و ${toPersianDigits(merged.updatedCount)} پرونده به‌روزرسانی شد.`,
      });
    }
    setShowImport(false);
    setImportStep('upload');
    setImportSheet(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <Card
        title="پایگاه جامع پرسنل"
        subtitle="مشخصات کامل، نوع شغل، محل خدمت، شماره حساب‌های ملی/جام جم/سروش/شبا و مبالغ ثبت‌شده برای هر حساب."
        actions={
          <>
            <Button size="sm" onClick={() => (fileRef.current as HTMLInputElement | null)?.click()}>
              <Upload className="w-3 h-3" aria-hidden="true" /> ورود از اکسل
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) {
                  setShowImport(true);
                  setImportStep('upload');
                  void handleFile(file);
                }
              }}
            />
            <Button size="sm" variant="primary" onClick={openNew}>
              <UserPlus className="w-3 h-3" aria-hidden="true" /> پرسنل جدید
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                downloadXlsx(buildPersonnelTemplateWorkbook(), 'الگوی-ورود-پرسنل.xlsx');
                setNotice({
                  type: 'ok',
                  text: 'الگوی خالی با فهرست‌های کشویی و فرمول‌های آماده دانلود شد؛ آن را پر کنید و دوباره بارگذاری کنید.',
                });
              }}
              title="دانلود قالب خالی برای تکمیل دستی در اکسل"
            >
              <FileSpreadsheet className="w-3 h-3" aria-hidden="true" /> دانلود الگو
            </Button>
            <Button size="sm" onClick={handleExport}>
              <Download className="w-3 h-3" aria-hidden="true" /> خروجی اکسل با فرمول
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat label="کل پرسنل" value={toPersianDigits(persons.length)} icon={Users} />
          <Stat label="پرسنل فعال" value={toPersianDigits(stats.active)} icon={BadgeCheck} tone="ok" />
          <Stat
            label="شماره حساب ثبت‌شده"
            value={toPersianDigits(stats.accounts)}
            icon={FileSpreadsheet}
            tone="teal"
          />
          <Stat
            label="جمع مبالغ ثبت‌شده"
            value={`${formatMoney(stats.totalAmounts)}`}
            hint={currency}
            icon={Sparkles}
            tone="amber"
          />
        </div>

        {duplicateNationalIds.size > 0 && (
          <div className="mt-3">
            <Notice type="warn">
              {toPersianDigits(duplicateNationalIds.size)} کد ملی تکراری و{' '}
              {toPersianDigits(duplicateAccounts.size)} شماره حساب تکراری در پایگاه وجود دارد. برای دیدن
              فقط ردیف‌های مشکوک، دکمه «فقط تکراری‌ها» را فعال کنید.
            </Notice>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="جستجو" className="min-w-[180px] flex-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputClass} pr-7`}
                placeholder="نام، کد ملی، شماره حساب، سمت..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </div>
          </Field>
          <Field label="نوع شغل">
            <select
              className={inputClass}
              value={jobFilter}
              onChange={(e) => {
                setJobFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">همه</option>
              {jobTypes.map((j) => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </Field>
          <Field label="محل خدمت">
            <select
              className={inputClass}
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">همه</option>
              {locations.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="وضعیت">
            <select
              className={inputClass}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                setPage(0);
              }}
            >
              <option value="all">همه</option>
              <option value="active">فعال</option>
              <option value="inactive">غیرفعال</option>
            </select>
          </Field>
          <Button
            size="sm"
            variant={duplicateOnly ? 'primary' : 'secondary'}
            onClick={() => {
              setDuplicateOnly((v) => !v);
              setPage(0);
            }}
          >
            <Copy className="w-3 h-3" aria-hidden="true" /> فقط تکراری‌ها
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setQuery('');
              setJobFilter('');
              setLocationFilter('');
              setStatusFilter('all');
              setDuplicateOnly(false);
              setPage(0);
            }}
          >
            پاک‌کردن فیلترها
          </Button>
        </div>
      </Card>

      {notice && <Notice type={notice.type}>{notice.text}</Notice>}

      <Card
        title={`فهرست پرسنل (${toPersianDigits(filtered.length)} از ${toPersianDigits(persons.length)})`}
        subtitle="برای ویرایش پرونده روی ردیف کلیک کنید. انتخاب چند ردیف، خروجی اکسل را محدود به همان ردیف‌ها می‌کند."
        actions={
          <>
            <Field label="ستون‌های مبلغ در اکسل">
              <select
                className={`${inputClass} !py-1`}
                value={amountSlots}
                onChange={(e) => setAmountSlots(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{toPersianDigits(n)} ستون</option>
                ))}
              </select>
            </Field>
            {selectedIds.size > 0 && (
              <Button size="sm" onClick={() => setSelectedIds(new Set())}>
                لغو انتخاب ({toPersianDigits(selectedIds.size)})
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onImportIntoPayroll(persons)}
              title="افزودن/به‌روزرسانی همین افراد در سامانه حقوق و دستمزد"
            >
              <Upload className="w-3 h-3" aria-hidden="true" /> انتقال به سامانه حقوق
            </Button>
          </>
        }
      >
        <div className="overflow-x-auto -mx-4 px-4">
          <table className="w-full text-[11px] border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-100 text-slate-600">
                <th className="p-1.5 border border-slate-200 w-8" />
                <th className="p-1.5 border border-slate-200 text-right cursor-pointer" onClick={() => { setSortKey('fullName'); setSortAsc((v) => !v); }}>
                  نام و نام خانوادگی {sortKey === 'fullName' ? (sortAsc ? '▲' : '▼') : ''}
                </th>
                <th className="p-1.5 border border-slate-200 text-center cursor-pointer" onClick={() => { setSortKey('nationalId'); setSortAsc((v) => !v); }}>
                  کد ملی {sortKey === 'nationalId' ? (sortAsc ? '▲' : '▼') : ''}
                </th>
                <th className="p-1.5 border border-slate-200 text-center cursor-pointer" onClick={() => { setSortKey('jobType'); setSortAsc((v) => !v); }}>
                  نوع شغل {sortKey === 'jobType' ? (sortAsc ? '▲' : '▼') : ''}
                </th>
                <th className="p-1.5 border border-slate-200 text-right">سمت</th>
                <th className="p-1.5 border border-slate-200 text-right cursor-pointer" onClick={() => { setSortKey('workLocation'); setSortAsc((v) => !v); }}>
                  محل خدمت {sortKey === 'workLocation' ? (sortAsc ? '▲' : '▼') : ''}
                </th>
                {ACCOUNT_FIELDS.map((field) => (
                  <th key={field.id} className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                    {field.shortLabel}
                  </th>
                ))}
                <th className="p-1.5 border border-slate-200 text-center">جمع مبالغ</th>
                <th className="p-1.5 border border-slate-200 text-center">وضعیت</th>
                <th className="p-1.5 border border-slate-200 text-center w-14">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={10 + ACCOUNT_FIELDS.length} className="p-6 text-center text-slate-500">
                    ردیفی مطابق فیلترها پیدا نشد.
                  </td>
                </tr>
              )}
              {pageRows.map((person) => {
                const totalAmount = person.accounts.reduce(
                  (sum, a) => sum + a.amounts.reduce((x, y) => x + y, 0),
                  0
                );
                return (
                  <tr key={person.id} className="hover:bg-teal-50/40">
                    <td className="p-1 border border-slate-200 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(person.id)}
                        onChange={() => toggleSelect(person.id)}
                        aria-label={`انتخاب ${person.fullName}`}
                      />
                    </td>
                    <td className="p-1 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => openEdit(person)}
                        className="text-teal-900 font-semibold hover:underline text-right"
                      >
                        {person.fullName || '—'}
                      </button>
                      <div className="text-[10px] text-slate-400">کد پرسنلی: {toPersianDigits(person.personnelCode || '—')}</div>
                    </td>
                    <td className={`p-1 border border-slate-200 text-center font-mono-num ${duplicateNationalIds.has(person.nationalId) ? 'bg-rose-50 text-rose-700 font-bold' : ''}`}>
                      {toPersianDigits(person.nationalId) || '—'}
                    </td>
                    <td className="p-1 border border-slate-200 text-center">{person.jobType || '—'}</td>
                    <td className="p-1 border border-slate-200">{person.jobTitle || '—'}</td>
                    <td className="p-1 border border-slate-200">{person.workLocation || '—'}</td>
                    {ACCOUNT_FIELDS.map((field) => {
                      const account = person.accounts.find((a) => a.fieldId === (field.id as AccountFieldId));
                      const number = account?.number ?? '';
                      const isDup = number && duplicateAccounts.has(number);
                      return (
                        <td
                          key={field.id}
                          className={`p-1 border border-slate-200 text-center font-mono-num text-[10px] ${isDup ? 'bg-rose-50 text-rose-700 font-bold' : ''}`}
                          title={isDup ? 'شماره حساب تکراری' : number}
                        >
                          {number ? number.length > 16 ? `${number.slice(0, 8)}…${number.slice(-6)}` : number : '—'}
                        </td>
                      );
                    })}
                    <td className="p-1 border border-slate-200 text-center font-mono-num">
                      {totalAmount > 0 ? formatMoney(totalAmount) : '—'}
                    </td>
                    <td className="p-1 border border-slate-200 text-center">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] ${
                          person.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {person.isActive ? 'فعال' : 'غیرفعال'}
                      </span>
                    </td>
                    <td className="p-1 border border-slate-200 text-center">
                      <div className="flex items-center justify-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEdit(person)}
                          className="p-1 text-slate-500 hover:text-teal-800 hover:bg-teal-50 rounded"
                          aria-label="ویرایش"
                        >
                          <FileSpreadsheet className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(person.id)}
                          className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            نمایش {toPersianDigits(pageRows.length)} ردیف از {toPersianDigits(filtered.length)} — صفحه{' '}
            {toPersianDigits(safePage + 1)} از {toPersianDigits(pageCount)}
          </span>
          <div className="flex items-center gap-1">
            <Button size="sm" disabled={safePage <= 0} onClick={() => setPage(safePage - 1)}>قبلی</Button>
            <Button size="sm" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>بعدی</Button>
          </div>
        </div>
      </Card>

      <Card title="فیلدهای موجود در پرونده" subtitle="خروجی اکسل همه این ستون‌ها را با فرمول‌های آماده دارد.">
        <div className="flex flex-wrap gap-1.5">
          {STUDIO_FIELDS.map((field) => (
            <span
              key={field.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px]"
            >
              {field.label}
            </span>
          ))}
        </div>
      </Card>

      {showEditor && (
        <PersonEditor
          person={editing}
          currency={currency}
          onSave={handleSave}
          onClose={() => {
            setEditing(null);
            setShowEditor(false);
          }}
        />
      )}

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-5xl bg-white rounded-lg border border-slate-200 shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ورود پرسنل از فایل اکسل</h3>
              <Button size="sm" variant="ghost" onClick={() => { setShowImport(false); setImportStep('upload'); setImportSheet(null); }}>
                بستن
              </Button>
            </div>
            <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
              {importStep === 'upload' && (
                <FileDropZone
                  label="فایل اکسل پرسنل"
                  onFile={(file) => void handleFile(file)}
                  hint="پشتیبانی از xlsx و csv — ستون‌ها به‌صورت خودکار شناسایی می‌شوند"
                />
              )}
              {busy && <Notice type="warn">در حال خواندن فایل...</Notice>}
              {importStep === 'mapping' && importSheet && (
                <>
                  <Notice type="ok">
                    فایل «{importSheet.sheet.fileName}» خوانده شد: {toPersianDigits(importSheet.sheet.rows.length)} ردیف.
                    تطبیق ستون‌ها را بررسی کنید.
                  </Notice>
                  <MappingEditor
                    sheet={importSheet.sheet}
                    mapping={importMapping}
                    onChange={setImportMapping}
                  />
                  <label className="flex items-center gap-2 text-[11px] text-slate-700">
                    <input type="checkbox" checked={importReplace} onChange={(e) => setImportReplace(e.target.checked)} />
                    جایگزینی کامل پایگاه با این فایل (در غیر این صورت ادغام با پرونده‌های موجود)
                  </label>
                  <div className="flex items-center justify-end gap-2">
                    <Button onClick={() => { setImportStep('upload'); setImportSheet(null); }}>فایل دیگر</Button>
                    <Button variant="primary" onClick={applyImport}>
                      <Plus className="w-3 h-3" aria-hidden="true" /> اعمال ورود اطلاعات
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

const Stat: React.FC<{
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'default' | 'ok' | 'teal' | 'amber';
}> = ({ label, value, hint, icon: Icon, tone = 'default' }) => {
  const toneClass = {
    default: 'bg-slate-50 border-slate-200 text-slate-800',
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    teal: 'bg-teal-50 border-teal-200 text-teal-800',
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
  }[tone];
  return (
    <div className={`border rounded-md p-2.5 ${toneClass}`}>
      <div className="flex items-center gap-1.5 text-[10px] font-medium opacity-80">
        <Icon className="w-3 h-3" />
        <span>{label}</span>
      </div>
      <div className="mt-1 text-base font-bold font-mono-num tabular-nums">{value}</div>
      {hint && <div className="text-[10px] opacity-70">{hint}</div>}
    </div>
  );
};
