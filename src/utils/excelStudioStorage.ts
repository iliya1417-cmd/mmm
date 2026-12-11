import type { Employee } from '../types/payroll';
import {
  ACCOUNT_FIELDS,
  emptyMasterPerson,
  makeMasterId,
  normalizePerson,
  type AccountFieldId,
  type MasterPersonnel,
} from './excelStudioModel';
import { personsFromEmployees } from './excelStudioImport';

const STORAGE_KEY = 'lak_excel_personnel_v1';

export function loadMasterPersonnel(employees: ReadonlyArray<Employee>): MasterPersonnel[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const persons: MasterPersonnel[] = parsed
          .filter((p) => p && typeof p === 'object')
          .map((p) =>
            normalizePerson({
              ...emptyMasterPerson(),
              ...p,
              accounts: Array.isArray(p.accounts) && p.accounts.length > 0
                ? p.accounts
                : emptyMasterPerson().accounts,
            })
          );
        if (persons.length > 0) return persons;
      }
    }
  } catch {
    // ignore corrupted storage and fall back to payroll employees
  }
  return personsFromEmployees(employees);
}

export function saveMasterPersonnel(persons: ReadonlyArray<MasterPersonnel>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persons));
  } catch {
    // ignore quota errors
  }
}

export function resetMasterPersonnelFromEmployees(
  employees: ReadonlyArray<Employee>
): MasterPersonnel[] {
  const persons = personsFromEmployees(employees);
  saveMasterPersonnel(persons);
  return persons;
}

/** Builds a ready-to-use sample dataset that demonstrates duplicate detection. */
export function buildSamplePersonnel(): MasterPersonnel[] {
  const rows: Array<{
    fullName: string;
    nationalId: string;
    personnelCode: string;
    jobType: string;
    jobTitle: string;
    workLocation: string;
    national: string;
    jamjam: string;
    soroush: string;
    other: string;
    mobile: string;
    hireDate: string;
    children: number;
  }> = [
    { fullName: 'امیرحسین رضایی', nationalId: '0014589632', personnelCode: '1001', jobType: 'کارشناس', jobTitle: 'کارشناس ارشد تولید', workLocation: 'ستاد مرکزی تهران', national: 'IR450170000000102548963214', jamjam: 'JAM-1001-55480', soroush: '1001-778-99', other: '0214587963214', mobile: '09123456789', hireDate: '1400/02/15', children: 2 },
    { fullName: 'محمدمهدی کریمی', nationalId: '0014589632', personnelCode: '1002', jobType: 'کارشناس', jobTitle: 'کارشناس تامین صدا', workLocation: 'تهران — ساختمان صدا', national: 'IR120120000000458712369852', jamjam: 'JAM-1002-55481', soroush: '1002-778-99', other: '0214587963215', mobile: '09121112233', hireDate: '1399/11/03', children: 1 },
    { fullName: 'علیرضا شریفی', nationalId: '0025478963', personnelCode: '1003', jobType: 'مدیر', jobTitle: 'سردبیر خبر', workLocation: 'ستاد مرکزی تهران', national: 'IR880190000000332145698741', jamjam: 'JAM-1003-55482', soroush: '1003-778-99', other: '0214587963216', mobile: '09127778899', hireDate: '1395/05/12', children: 3 },
    { fullName: 'زهرا موسوی', nationalId: '0087459631', personnelCode: '1004', jobType: 'کارمند', jobTitle: 'کارشناس مالی', workLocation: 'تهران — مالی و اداری', national: 'IR450170000000102548963214', jamjam: 'JAM-1004-55483', soroush: '1004-778-99', other: '0214587963217', mobile: '09351234567', hireDate: '1401/01/20', children: 0 },
    { fullName: 'سعید احمدی', nationalId: '0045871269', personnelCode: '1005', jobType: 'کارگر', jobTitle: 'اپراتور پخش', workLocation: 'تهران — پخش', national: 'IR550120000000778899665544', jamjam: 'JAM-1005-55484', soroush: '', other: '', mobile: '09195554433', hireDate: '1402/04/02', children: 1 },
    { fullName: 'فاطمه رحیمی', nationalId: '0078412365', personnelCode: '1006', jobType: 'کارشناس', jobTitle: 'کارشناس فضای مجازی', workLocation: 'تهران — فضای مجازی', national: 'IR330180000000998877665522', jamjam: 'JAM-1006-55485', soroush: '1006-778-99', other: '0214587963218', mobile: '09367778811', hireDate: '1400/09/10', children: 2 },
    { fullName: 'حسین نوروزی', nationalId: '0012365478', personnelCode: '1007', jobType: 'پیمانکار', jobTitle: 'پیمانکار تاسیسات', workLocation: 'تهران — پشتیبانی', national: '', jamjam: '', soroush: '', other: '', mobile: '09128889900', hireDate: '1398/02/01', children: 4 },
    { fullName: 'مریم کاظمی', nationalId: '0078945612', personnelCode: '1008', jobType: 'کارمند', jobTitle: 'کارشناس آموزش', workLocation: 'ستاد مرکزی تهران', national: 'IR120120000000458712369852', jamjam: 'JAM-1008-55486', soroush: '', other: '', mobile: '09331112222', hireDate: '1397/07/07', children: 1 },
    { fullName: 'بابک صادقی', nationalId: '0056987412', personnelCode: '1009', jobType: 'مدیر', jobTitle: 'مدیر فنی', workLocation: 'تهران — فنی و مهندسی', national: 'IR770140000000223344556677', jamjam: 'JAM-1009-55487', soroush: '1009-778-99', other: '0214587963219', mobile: '09121234500', hireDate: '1394/10/10', children: 2 },
    { fullName: 'نگین علوی', nationalId: '0096325874', personnelCode: '1010', jobType: 'کارشناس', jobTitle: 'کارشناس تولید سیما', workLocation: 'استودیو تولید سیما', national: 'IR880190000000332145698741', jamjam: 'JAM-1010-55488', soroush: '', other: '', mobile: '09355556666', hireDate: '1403/03/03', children: 0 },
  ];

  return rows.map((row, idx) => {
    const [firstName, ...rest] = row.fullName.split(' ');
    const accounts = ACCOUNT_FIELDS.map((field) => {
      const map: Record<AccountFieldId, string> = {
        accountNational: row.national,
        accountJamjam: row.jamjam,
        accountSoroush: row.soroush,
        accountOther: row.other,
        sheba: row.national,
      };
      const amounts =
        field.id === 'accountNational'
          ? [12_500_000 + idx * 350_000, 3_200_000, 0]
          : field.id === 'accountJamjam'
            ? [8_000_000, 0, 0]
            : [];
      return {
        fieldId: field.id as AccountFieldId,
        label: field.label,
        number: map[field.id as AccountFieldId] ?? '',
        amounts,
      };
    });
    return normalizePerson({
      ...emptyMasterPerson(),
      id: `sample-${idx + 1}`,
      firstName,
      lastName: rest.join(' '),
      fullName: row.fullName,
      nationalId: row.nationalId,
      personnelCode: row.personnelCode,
      jobType: row.jobType,
      jobTitle: row.jobTitle,
      department: row.jobTitle,
      workLocation: row.workLocation,
      employmentType: idx % 4 === 0 ? 'رسمی' : idx % 3 === 0 ? 'ماده ۲۸' : 'شرکتی سروش',
      bankName: 'بانک ملی ایران',
      mobileNumber: row.mobile,
      workPhone: '02188776655',
      maritalStatus: idx % 2 === 0 ? 'متاهل' : 'مجرد',
      childrenCount: row.children,
      hireDate: row.hireDate,
      isActive: idx !== 6,
      accounts,
    });
  });
}

export function makePersonFromSample(seed: number): MasterPersonnel {
  return {
    ...emptyMasterPerson(),
    id: makeMasterId(String(seed)),
  };
}
