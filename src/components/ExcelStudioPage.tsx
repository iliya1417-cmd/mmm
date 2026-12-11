import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Copy,
  Database,
  FileSpreadsheet,
  Info,
  RotateCcw,
  Sparkles,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { CurrencyUnit, Employee } from '../types/payroll';
import { toPersianDigits } from '../utils/payroll';
import type { MasterPersonnel, StudioSheet } from '../utils/excelStudioModel';
import { STUDIO_FIELD_BY_ID } from '../utils/excelStudioModel';
import { personsFromSheet } from '../utils/excelStudioImport';
import { masterPersonsToSheet } from '../utils/excelStudioRules';
import {
  buildSamplePersonnel,
  resetMasterPersonnelFromEmployees,
} from '../utils/excelStudioStorage';
import { PersonnelDatabasePanel } from './excel-studio/PersonnelDatabasePanel';
import { ComparisonPanel } from './excel-studio/ComparisonPanel';
import { DuplicatesSplitPanel } from './excel-studio/DuplicatesSplitPanel';
import { ConditionPanel } from './excel-studio/ConditionPanel';
import { Button } from './excel-studio/shared';

type TabId = 'database' | 'compare' | 'duplicates' | 'condition';

interface ExcelStudioPageProps {
  persons: MasterPersonnel[];
  currency: CurrencyUnit;
  employees: Employee[];
  onChangePersons: (next: MasterPersonnel[]) => void;
  onReplacePersons: (next: MasterPersonnel[]) => void;
  onImportIntoPayroll: (persons: MasterPersonnel[]) => void;
}

const TABS: Array<{
  id: TabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  {
    id: 'database',
    label: 'پایگاه جامع پرسنل',
    subtitle: 'مشخصات، نوع شغل، شماره حساب‌ها و مبالغ',
    icon: Database,
  },
  {
    id: 'compare',
    label: 'مقایسه دو فایل اکسل',
    subtitle: 'تکراری‌ها، مشترک‌ها و اختلاف‌ها',
    icon: ArrowLeftRight,
  },
  {
    id: 'duplicates',
    label: 'استخراج تکراری و تفکیک',
    subtitle: 'یافتن تکرار و تقسیم داده‌ها',
    icon: Copy,
  },
  {
    id: 'condition',
    label: 'کادر شرط و گزارش نهایی',
    subtitle: 'شرط شما + گزارش آماده اکسل',
    icon: SlidersHorizontal,
  },
];

export const ExcelStudioPage: React.FC<ExcelStudioPageProps> = ({
  persons,
  currency,
  employees,
  onChangePersons,
  onReplacePersons,
  onImportIntoPayroll,
}) => {
  const [tab, setTab] = useState<TabId>('database');

  const masterSheet: StudioSheet = useMemo(
    () => masterPersonsToSheet(persons),
    [persons]
  );

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 sm:px-5 py-4 bg-gradient-to-l from-teal-50 via-white to-white border-b border-slate-200">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-teal-700 text-white">
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                </span>
                <h1 className="text-base sm:text-lg font-bold text-slate-900">
                  کارگاه اکسل و پایگاه جامع پرسنل
                </h1>
              </div>
              <p className="mt-1.5 text-[11px] sm:text-xs text-slate-600 leading-relaxed max-w-3xl">
                فایل اکسل بسازید که <b>همه فرمول‌ها، قالب‌بندی شرطی، فهرست‌های کشویی و گزارش‌های زنده</b> را
                درون خود داشته باشد؛ یا دو فایل را مقایسه کنید، تکراری‌ها و شماره حساب‌های تکراری را جدا کنید،
                شرط دلخواه خود را در یک کادر بنویسید و گزارش نهایی بگیرید.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                onClick={() => onReplacePersons(buildSamplePersonnel())}
                title="بارگذاری ۱۰ پرسنل نمونه با داده‌های تکراری برای آزمایش"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" /> داده نمونه
              </Button>
              <Button
                size="sm"
                onClick={() => onReplacePersons(resetMasterPersonnelFromEmployees(employees))}
                title="ساخت پایگاه از کارمندان فعلی سامانه حقوق و دستمزد"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" /> از کارمندان سامانه
              </Button>
            </div>
          </div>
        </div>

        <nav className="flex overflow-x-auto px-2" aria-label="بخش‌های کارگاه اکسل">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-start gap-2 px-3 py-2.5 border-b-2 transition-colors shrink-0 min-w-[150px] text-right ${
                  active
                    ? 'border-teal-600 text-teal-900 bg-teal-50/40'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold whitespace-nowrap">{item.label}</span>
                  <span className="block text-[10px] text-slate-500 whitespace-nowrap">{item.subtitle}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </section>

      {tab === 'database' && (
        <PersonnelDatabasePanel
          persons={persons}
          currency={currency}
          employees={employees}
          onChange={onChangePersons}
          onReplaceAll={onReplacePersons}
          onImportIntoPayroll={onImportIntoPayroll}
        />
      )}
      {tab === 'compare' && <ComparisonPanel masterSheet={masterSheet} />}
      {tab === 'duplicates' && <DuplicatesSplitPanel masterSheet={masterSheet} />}
      {tab === 'condition' && <ConditionPanel masterSheet={masterSheet} />}

      <section className="bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div className="flex items-start gap-2 text-[11px] text-slate-600 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <b className="text-slate-800">درباره فایل‌های خروجی:</b> فایل‌های ساخته‌شده با فرمول‌های واقعی اکسل
            (COUNTIF، SUMIF، AVERAGEIF، IFERROR، SUM)، قالب‌بندی شرطی Duplicate Values، فهرست‌های کشویی، froze pane و
            کاربرگ راهنما ساخته می‌شوند — به‌محض باز کردن در Excel یا LibreOffice همه نتایج قابل محاسبه و ویرایش هستند.
            <div className="mt-1 text-slate-500">
              تعداد فیلدهای پشتیبانی‌شده: {toPersianDigits(Object.keys(STUDIO_FIELD_BY_ID).length)} — 
              ورودی‌ها: xlsx / xls / csv — خروجی: xlsx با فرمول.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
