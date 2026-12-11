import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { CurrencyUnit } from '../../types/payroll';
import { formatMoney, toPersianDigits } from '../../utils/payroll';
import type {
  AccountFieldId,
  MasterPersonnel,
  StudioSheet,
} from '../../utils/excelStudioModel';
import {
  ACCOUNT_FIELDS,
  STUDIO_FIELDS,
  STUDIO_FIELD_BY_ID,
  emptyMasterPerson,
  getFieldValue,
  normalizePerson,
} from '../../utils/excelStudioModel';
import { personsFromSheet } from '../../utils/excelStudioImport';
import type { StudioFieldId } from '../../utils/excelStudioModel';

/* ------------------------------------------------------------------ */
/* Small primitives                                                    */
/* ------------------------------------------------------------------ */

export const Card: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  tone?: 'default' | 'teal' | 'amber';
}> = ({ title, subtitle, actions, children, className = '', tone = 'default' }) => {
  const toneClass =
    tone === 'teal'
      ? 'border-teal-200 bg-teal-50/40'
      : tone === 'amber'
        ? 'border-amber-200 bg-amber-50/40'
        : 'border-slate-200 bg-white';
  return (
    <section className={`border rounded-lg overflow-hidden ${toneClass} ${className}`}>
      <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md';
  }
> = ({ variant = 'secondary', size = 'md', className = '', children, ...rest }) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap';
  const variants: Record<string, string> = {
    primary: 'bg-teal-700 text-white hover:bg-teal-800 border border-teal-700',
    secondary: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100',
    ghost: 'bg-transparent text-slate-600 border border-transparent hover:bg-slate-100',
    danger: 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100',
  };
  const sizes: Record<string, string> = {
    sm: 'px-2 py-1 text-[11px]',
    md: 'px-3 py-1.5 text-xs',
  };
  return (
    <button type="button" className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...rest}>
      {children}
    </button>
  );
};

export const Field: React.FC<{
  label: string;
  children: React.ReactNode;
  hint?: string;
  className?: string;
}> = ({ label, children, hint, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="block text-[11px] font-medium text-slate-600 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-[10px] text-slate-400 mt-0.5">{hint}</span>}
  </label>
);

export const inputClass =
  'w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600';

export const Notice: React.FC<{ type: 'ok' | 'warn' | 'error'; children: React.ReactNode }> = ({
  type,
  children,
}) => {
  const map = {
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    warn: 'bg-amber-50 border-amber-200 text-amber-900',
    error: 'bg-rose-50 border-rose-200 text-rose-800',
  } as const;
  const Icon = type === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[11px] ${map[type]}`}>
      <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
      <div className="leading-relaxed">{children}</div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Mapping editor (headers → studio fields)                            */
/* ------------------------------------------------------------------ */

export const MappingEditor: React.FC<{
  sheet: StudioSheet;
  mapping: Partial<Record<StudioFieldId, number>>;
  onChange: (next: Partial<Record<StudioFieldId, number>>) => void;
  compact?: boolean;
}> = ({ sheet, mapping, onChange, compact = false }) => {
  const usedFields = useMemo(() => Object.keys(mapping) as StudioFieldId[], [mapping]);
  return (
    <div className="space-y-2">
      <div className="text-[11px] text-slate-500 leading-relaxed">
        ستون‌های فایل شناسایی شد: {toPersianDigits(sheet.headers.length)} ستون و{' '}
        {toPersianDigits(sheet.rows.length)} ردیف داده. اگر تطبیق زیر اشتباه است، برای هر فیلد ستون درست را
        انتخاب کنید.
      </div>
      <div className={`grid gap-2 ${compact ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'}`}>
        {STUDIO_FIELDS.map((field) => {
          const value = mapping[field.id];
          return (
            <div key={field.id} className="border border-slate-200 rounded-md p-2 bg-white">
              <div className="text-[10px] font-semibold text-slate-500 mb-1 truncate" title={field.label}>
                {field.label}
              </div>
              <select
                className={`${inputClass} !py-1`}
                value={value === undefined ? '' : value}
                onChange={(e) => {
                  const next = { ...mapping };
                  const raw = e.target.value;
                  if (raw === '') delete next[field.id];
                  else next[field.id] = Number(raw);
                  onChange(next);
                }}
              >
                <option value="">— انتخاب نشده —</option>
                {sheet.headers.map((header, idx) => (
                  <option key={idx} value={idx}>
                    {header} {idx < (sheet.rows[0]?.cells.length ?? 0) ? `(${sheet.rows[0]?.cells[idx] ?? ''})` : ''}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      <div className="text-[10px] text-slate-500">
        فیلدهای انتخاب‌شده: {toPersianDigits(usedFields.length)} از {toPersianDigits(STUDIO_FIELDS.length)}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Person editor modal                                                 */
/* ------------------------------------------------------------------ */

interface PersonEditorProps {
  person: MasterPersonnel | null;
  currency: CurrencyUnit;
  onSave: (person: MasterPersonnel) => void;
  onClose: () => void;
}

export const PersonEditor: React.FC<PersonEditorProps> = ({ person, currency, onSave, onClose }) => {
  const [draft, setDraft] = useState<MasterPersonnel>(person ?? emptyMasterPerson());
  const amountSlots = 4;

  const update = (patch: Partial<MasterPersonnel>) => setDraft((prev) => ({ ...prev, ...patch }));
  const updateAccount = (fieldId: AccountFieldId, patch: { number?: string; amounts?: number[] }) => {
    setDraft((prev) => ({
      ...prev,
      accounts: prev.accounts.map((acc) =>
        acc.fieldId === fieldId ? { ...acc, ...patch } : acc
      ),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-3 sm:p-6 overflow-y-auto no-print">
      <div className="w-full max-w-4xl bg-white rounded-lg border border-slate-200 shadow-xl">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {person ? `ویرایش پرونده ${person.fullName}` : 'افزودن پرسنل جدید'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:bg-slate-100 rounded">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label="نام">
              <input className={inputClass} value={draft.firstName} onChange={(e) => update({ firstName: e.target.value })} />
            </Field>
            <Field label="نام خانوادگی">
              <input className={inputClass} value={draft.lastName} onChange={(e) => update({ lastName: e.target.value })} />
            </Field>
            <Field label="کد ملی">
              <input className={`${inputClass} font-mono-num`} value={draft.nationalId} onChange={(e) => update({ nationalId: e.target.value })} />
            </Field>
            <Field label="کد پرسنلی">
              <input className={`${inputClass} font-mono-num`} value={draft.personnelCode} onChange={(e) => update({ personnelCode: e.target.value })} />
            </Field>
            <Field label="نوع شغل" hint="مبنای گزارش تحلیل شغلی">
              <input className={inputClass} value={draft.jobType} onChange={(e) => update({ jobType: e.target.value })} />
            </Field>
            <Field label="عنوان شغلی / سمت">
              <input className={inputClass} value={draft.jobTitle} onChange={(e) => update({ jobTitle: e.target.value })} />
            </Field>
            <Field label="واحد / دپارتمان">
              <input className={inputClass} value={draft.department} onChange={(e) => update({ department: e.target.value })} />
            </Field>
            <Field label="محل خدمت">
              <input className={inputClass} value={draft.workLocation} onChange={(e) => update({ workLocation: e.target.value })} />
            </Field>
            <Field label="نوع همکاری / قرارداد">
              <input className={inputClass} value={draft.employmentType} onChange={(e) => update({ employmentType: e.target.value })} />
            </Field>
            <Field label="بانک">
              <input className={inputClass} value={draft.bankName} onChange={(e) => update({ bankName: e.target.value })} />
            </Field>
            <Field label="موبایل">
              <input className={`${inputClass} font-mono-num`} value={draft.mobileNumber} onChange={(e) => update({ mobileNumber: e.target.value })} />
            </Field>
            <Field label="تلفن محل کار">
              <input className={`${inputClass} font-mono-num`} value={draft.workPhone} onChange={(e) => update({ workPhone: e.target.value })} />
            </Field>
            <Field label="وضعیت تأهل">
              <select className={inputClass} value={draft.maritalStatus} onChange={(e) => update({ maritalStatus: e.target.value })}>
                <option value="">—</option>
                <option value="مجرد">مجرد</option>
                <option value="متاهل">متاهل</option>
              </select>
            </Field>
            <Field label="تعداد فرزندان">
              <input
                type="number"
                min={0}
                className={inputClass}
                value={draft.childrenCount}
                onChange={(e) => update({ childrenCount: Math.max(0, Number(e.target.value) || 0) })}
              />
            </Field>
            <Field label="تاریخ استخدام">
              <input className={`${inputClass} font-mono-num`} value={draft.hireDate} onChange={(e) => update({ hireDate: e.target.value })} placeholder="1400/01/01" />
            </Field>
            <Field label="وضعیت پرسنلی">
              <select
                className={inputClass}
                value={draft.isActive ? '1' : '0'}
                onChange={(e) => update({ isActive: e.target.value === '1' })}
              >
                <option value="1">فعال</option>
                <option value="0">غیرفعال</option>
              </select>
            </Field>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <h4 className="text-xs font-bold text-slate-800 mb-2">
              شماره حساب‌ها و مبالغ ({toPersianDigits(amountSlots)} ستون مبلغ برای هر حساب)
            </h4>
            <div className="space-y-2.5">
              {ACCOUNT_FIELDS.map((field) => {
                const account = draft.accounts.find((a) => a.fieldId === field.id);
                return (
                  <div key={field.id} className="border border-slate-200 rounded-md p-2 bg-slate-50/60">
                    <div className="text-[11px] font-semibold text-slate-700 mb-1.5">{field.label}</div>
                    <div className="grid sm:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] gap-1.5">
                      <input
                        className={`${inputClass} font-mono-num`}
                        placeholder="شماره حساب / شبا"
                        value={account?.number ?? ''}
                        onChange={(e) => updateAccount(field.id as AccountFieldId, { number: e.target.value })}
                      />
                      {Array.from({ length: amountSlots }, (_, i) => (
                        <input
                          key={i}
                          className={`${inputClass} font-mono-num text-center`}
                          placeholder={`مبلغ ${i + 1}`}
                          value={account?.amounts[i] ? String(account.amounts[i]) : ''}
                          onChange={(e) => {
                            const amounts = [...(account?.amounts ?? [])];
                            while (amounts.length < amountSlots) amounts.push(0);
                            amounts[i] = Math.max(0, Number(e.target.value.replace(/[^\d]/g, '')) || 0);
                            updateAccount(field.id as AccountFieldId, { amounts });
                          }}
                        />
                      ))}
                    </div>
                    {account && account.amounts.some((x) => x > 0) && (
                      <div className="text-[10px] text-slate-500 mt-1">
                        جمع: {formatMoney(account.amounts.reduce((s, x) => s + x, 0))} {currency}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <Button onClick={onClose}>انصراف</Button>
          <Button
            variant="primary"
            onClick={() => onSave(normalizePerson({ ...draft, fullName: `${draft.firstName} ${draft.lastName}`.trim() }))}
            disabled={!draft.firstName.trim() && !draft.lastName.trim()}
          >
            ذخیره پرونده
          </Button>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Generic file drop zone                                              */
/* ------------------------------------------------------------------ */

export const FileDropZone: React.FC<{
  label: string;
  fileName?: string;
  rowCount?: number;
  onFile: (file: File) => void;
  onClear?: () => void;
  hint?: string;
  tone?: 'teal' | 'slate';
}> = ({ label, fileName, rowCount, onFile, onClear, hint, tone = 'teal' }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`rounded-lg border-2 border-dashed p-3 text-center transition-colors ${
        fileName
          ? tone === 'teal'
            ? 'border-teal-300 bg-teal-50/50'
            : 'border-slate-300 bg-slate-50'
          : 'border-slate-300 bg-white hover:border-teal-400 hover:bg-teal-50/30'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <FileSpreadsheet className="w-5 h-5 mx-auto text-teal-700" aria-hidden="true" />
      <div className="mt-1 text-[11px] font-semibold text-slate-800">{label}</div>
      {fileName ? (
        <>
          <div className="mt-0.5 text-[11px] text-teal-900 truncate" title={fileName}>
            {fileName}
          </div>
          <div className="text-[10px] text-slate-500">
            {toPersianDigits(rowCount ?? 0)} ردیف داده
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-1">
            <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
              <Upload className="w-3 h-3" aria-hidden="true" /> تغییر فایل
            </Button>
            {onClear && (
              <Button size="sm" variant="ghost" onClick={onClear}>
                حذف
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-1 text-[11px] text-teal-800 underline hover:text-teal-950"
          >
            انتخاب فایل اکسل / CSV
          </button>
          {hint && <div className="text-[10px] text-slate-400 mt-0.5">{hint}</div>}
        </>
      )}
    </div>
  );
};

export { STUDIO_FIELD_BY_ID, personsFromSheet, getFieldValue };
