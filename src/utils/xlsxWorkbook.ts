/**
 * A small but complete OOXML (.xlsx) writer used by the "Excel Workbench".
 *
 * Unlike the older single-purpose exporters in this project, this builder supports
 * multiple worksheets, real Excel formulas, Persian (RTL) layout, styled tables,
 * frozen panes, auto-filters, merged title rows, conditional formatting rules
 * (duplicate values) and data-validation drop-downs backed by a hidden list sheet.
 */

export type CellScalar = string | number | null | undefined;

export interface CellSpec {
  /** Literal value. Numbers are written as numeric cells (so Excel can calculate with them). */
  v?: CellScalar;
  /** Excel formula WITHOUT the leading "=" (e.g. `SUM(E2:E50)`). */
  f?: string;
  /** Style index (see STYLE constants). */
  s?: number;
}

export type RowSpec = Array<CellSpec | CellScalar>;

export interface ConditionalRule {
  sqref: string;
  type: 'duplicateValues' | 'expression' | 'cellIs';
  operator?: 'greaterThan' | 'lessThan' | 'equal' | 'notEqual' | 'between';
  formula?: string;
  dxfId: number;
  priority?: number;
}

export interface DataValidationSpec {
  sqref: string;
  listRange: string;
  promptTitle?: string;
  prompt?: string;
  errorTitle?: string;
  error?: string;
}

export interface WorksheetSpec {
  name: string;
  rows: RowSpec[];
  colWidths?: number[];
  freeze?: { row: number; col?: number };
  autoFilter?: string;
  merges?: string[];
  rtl?: boolean;
  hidden?: boolean;
  tabColor?: string;
  rowHeights?: Record<number, number>;
  conditionalRules?: ConditionalRule[];
  validations?: DataValidationSpec[];
  defaultRowHeight?: number;
  noGridLines?: boolean;
}

/* ------------------------------------------------------------------ */
/* Style catalogue                                                     */
/* ------------------------------------------------------------------ */

export const STYLE = {
  default: 0,
  header: 1,
  text: 2,
  number: 3,
  code: 4,
  total: 5,
  label: 6,
  warn: 7,
  ok: 8,
  title: 9,
  subtitle: 10,
  note: 11,
  money: 12,
  percent: 13,
  headerCenter: 14,
  stripText: 15,
  stripNumber: 16,
} as const;

/** dxf indices available for conditional formatting. */
export const DXF = {
  red: 0,
  green: 1,
  amber: 2,
} as const;

function stylesXml(): string {
  const numFmts =
    `<numFmts count="3">` +
    `<numFmt numFmtId="164" formatCode="#,##0"/>` +
    `<numFmt numFmtId="165" formatCode="#,##0;[Red]-#,##0"/>` +
    `<numFmt numFmtId="166" formatCode="0%"/>` +
    `</numFmts>`;

  const fonts =
    `<fonts count="7">` +
    // 0 body
    `<font><sz val="10"/><color theme="1"/><name val="Tahoma"/><family val="2"/></font>` +
    // 1 bold
    `<font><b/><sz val="10"/><color theme="1"/><name val="Tahoma"/><family val="2"/></font>` +
    // 2 header (white bold)
    `<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/><family val="2"/></font>` +
    // 3 title
    `<font><b/><sz val="15"/><color rgb="FF0F766E"/><name val="Tahoma"/><family val="2"/></font>` +
    // 4 muted
    `<font><i/><sz val="9"/><color rgb="FF64748B"/><name val="Tahoma"/><family val="2"/></font>` +
    // 5 red bold
    `<font><b/><sz val="10"/><color rgb="FFB91C1C"/><name val="Tahoma"/><family val="2"/></font>` +
    // 6 green bold
    `<font><b/><sz val="10"/><color rgb="FF047857"/><name val="Tahoma"/><family val="2"/></font>` +
    `</fonts>`;

  const fills =
    `<fills count="7">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    // 2 header teal
    `<fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill>` +
    // 3 zebra
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF0FDFA"/><bgColor indexed="64"/></patternFill></fill>` +
    // 4 totals
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>` +
    // 5 warn
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>` +
    // 6 ok
    `<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>`;

  const borders =
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right>` +
    `<top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>` +
    `</borders>`;

  const cellXfs =
    `<cellXfs count="17">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    // 1 header: align center, wrap
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>` +
    // 2 text: right align
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    // 3 number #,##0 center
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 4 code (text) center
    `<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 5 totals
    `<xf numFmtId="164" fontId="1" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 6 label (bold on header fill)
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    // 7 warn
    `<xf numFmtId="164" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 8 ok
    `<xf numFmtId="164" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 9 title
    `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    // 10 subtitle
    `<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    // 11 note (wrapped, no border)
    `<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="top" wrapText="1" readingOrder="2"/></xf>` +
    // 12 money with sign
    `<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 13 percent
    `<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    // 14 header center (alias of 1 for semantic use)
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>` +
    // 15 zebra text
    `<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    // 16 zebra number
    `<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    `</cellXfs>`;

  const dxfs =
    `<dxfs count="3">` +
    `<dxf><font><b/><color rgb="FFB91C1C"/></font><fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill></dxf>` +
    `<dxf><font><b/><color rgb="FF047857"/></font><fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill></dxf>` +
    `<dxf><font><b/><color rgb="FF92400E"/></font><fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill></dxf>` +
    `</dxfs>`;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    numFmts +
    fonts +
    fills +
    borders +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    cellXfs +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    dxfs +
    `</styleSheet>`
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function escapeXml(raw: string): string {
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function colLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

export function cellRef(row1: number, col0: number): string {
  return `${colLetter(col0)}${row1}`;
}

export function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function sanitizeSheetName(raw: string, fallback = 'Sheet'): string {
  const cleaned = (raw || fallback)
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned.slice(0, 31) || fallback).trim() || fallback;
}

/* ------------------------------------------------------------------ */
/* ZIP (store only, CRC32)                                             */
/* ------------------------------------------------------------------ */

function makeCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrc32Table();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

export function buildZipStore(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = entry.data;
    const checksum = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    localParts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

/* ------------------------------------------------------------------ */
/* Worksheet XML                                                       */
/* ------------------------------------------------------------------ */

function isNumericCell(cell: CellSpec): boolean {
  return cell.f !== undefined || (typeof cell.v === 'number' && Number.isFinite(cell.v));
}

function cellXml(cell: CellSpec | CellScalar, rowNo: number, col0: number): string {
  const ref = cellRef(rowNo, col0);
  if (cell === null || cell === undefined) return '';
  if (typeof cell !== 'object') {
    if (typeof cell === 'number' && Number.isFinite(cell)) {
      return `<c r="${ref}" s="${STYLE.number}"><v>${cell}</v></c>`;
    }
    const text = String(cell);
    if (!text) return '';
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
  }

  const styleAttr = cell.s !== undefined ? ` s="${cell.s}"` : '';
  if (cell.f) {
    const cached =
      cell.v === undefined || cell.v === null
        ? ''
        : typeof cell.v === 'number'
          ? `<v>${cell.v}</v>`
          : `<v>${escapeXml(String(cell.v))}</v>`;
    const isStringResult = typeof cell.v === 'string' && !Number.isFinite(Number(cell.v));
    const typeAttr = isStringResult ? ' t="str"' : '';
    return `<c r="${ref}"${styleAttr}${typeAttr}><f>${escapeXml(cell.f)}</f>${cached}</c>`;
  }
  if (cell.v === null || cell.v === undefined || cell.v === '') {
    return styleAttr ? `<c r="${ref}"${styleAttr}/>` : '';
  }
  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    return `<c r="${ref}"${styleAttr}><v>${cell.v}</v></c>`;
  }
  return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    String(cell.v)
  )}</t></is></c>`;
}

function sheetXml(spec: WorksheetSpec, sheetIndex: number): string {
  const rows = spec.rows ?? [];
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 1);
  const dimension = `A1:${colLetter(Math.max(0, maxCols - 1))}${Math.max(1, rows.length)}`;

  const colsXml =
    spec.colWidths && spec.colWidths.length > 0
      ? `<cols>${spec.colWidths
          .map(
            (w, i) =>
              `<col min="${i + 1}" max="${i + 1}" width="${Math.max(6, Math.min(70, w))}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

  const sheetData = rows
    .map((row, rowIdx) => {
      const rowNo = rowIdx + 1;
      const height = spec.rowHeights?.[rowNo];
      const heightAttr = height ? ` ht="${height}" customHeight="1"` : '';
      const cells = row.map((cell, colIdx) => cellXml(cell, rowNo, colIdx)).join('');
      return `<row r="${rowNo}"${heightAttr}>${cells}</row>`;
    })
    .join('');

  const selectionPane = spec.freeze
    ? `xSplit="${spec.freeze.col ?? 0}" ySplit="${spec.freeze.row}" topLeftCell="${cellRef(
        spec.freeze.row + 1,
        spec.freeze.col ?? 0
      )}" activePane="bottomRight" state="frozen"`
    : '';

  const sheetView =
    `<sheetViews><sheetView workbookViewId="0"${spec.rtl === false ? '' : ' rightToLeft="1"'}` +
    `${spec.noGridLines ? ' showGridLines="0"' : ''}>` +
    (selectionPane ? `<pane ${selectionPane}/><selection pane="bottomRight" activeCell="${
      spec.freeze ? cellRef(spec.freeze.row + 1, spec.freeze.col ?? 0) : 'A1'
    }" sqref="${spec.freeze ? cellRef(spec.freeze.row + 1, spec.freeze.col ?? 0) : 'A1'}"/>` : '') +
    `</sheetView></sheetViews>`;

  const sheetFormat = `<sheetFormatPr defaultRowHeight="${
    spec.defaultRowHeight ?? 18
  }"/>`;

  const autoFilter = spec.autoFilter
    ? `<autoFilter ref="${spec.autoFilter}"/>`
    : '';

  const merges =
    spec.merges && spec.merges.length > 0
      ? `<mergeCells count="${spec.merges.length}">${spec.merges
          .map((m) => `<mergeCell ref="${m}"/>`)
          .join('')}</mergeCells>`
      : '';

  const condRules =
    spec.conditionalRules && spec.conditionalRules.length > 0
      ? spec.conditionalRules
          .map((rule, i) => {
            const attrs =
              rule.type === 'duplicateValues'
                ? `type="duplicateValues"`
                : rule.type === 'cellIs'
                  ? `type="cellIs" operator="${rule.operator ?? 'equal'}"`
                  : `type="expression"`;
            const formula = rule.formula ? `<formula>${escapeXml(rule.formula)}</formula>` : '';
            return (
              `<conditionalFormatting sqref="${rule.sqref}">` +
              `<cfRule ${attrs} dxfId="${rule.dxfId}" priority="${rule.priority ?? i + 1}">${formula}</cfRule>` +
              `</conditionalFormatting>`
            );
          })
          .join('')
      : '';

  const validations =
    spec.validations && spec.validations.length > 0
      ? `<dataValidations count="${spec.validations.length}">${spec.validations
          .map(
            (v) =>
              `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${v.sqref}">` +
              `<formula1>${escapeXml(v.listRange)}</formula1>` +
              (v.promptTitle
                ? `<promptTitle>${escapeXml(v.promptTitle)}</promptTitle>`
                : '') +
              (v.prompt ? `<prompt>${escapeXml(v.prompt)}</prompt>` : '') +
              (v.errorTitle ? `<errorTitle>${escapeXml(v.errorTitle)}</errorTitle>` : '') +
              (v.error ? `<error>${escapeXml(v.error)}</error>` : '') +
              `</dataValidation>`
          )
          .join('')}</dataValidations>`
      : '';

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    (spec.tabColor
      ? `<sheetPr><tabColor rgb="${spec.tabColor}"/><pageSetUpPr fitToPage="0"/></sheetPr>`
      : '') +
    `<dimension ref="${dimension}"/>` +
    sheetView +
    sheetFormat +
    colsXml +
    `<sheetData>${sheetData}</sheetData>` +
    autoFilter +
    merges +
    condRules +
    validations +
    `<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>` +
    `<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
    `</worksheet>`
  );
}

/* ------------------------------------------------------------------ */
/* Workbook assembly                                                   */
/* ------------------------------------------------------------------ */

export interface WorkbookOptions {
  creator?: string;
  title?: string;
}

export function buildXlsxWorkbook(
  sheets: WorksheetSpec[],
  options: WorkbookOptions = {}
): Uint8Array {
  if (sheets.length === 0) {
    throw new Error('حداقل یک کاربرگ برای ساخت فایل اکسل لازم است.');
  }
  const encoder = new TextEncoder();
  const usedNames = new Set<string>();
  const safeSheets = sheets.map((sheet, idx) => {
    let base = sanitizeSheetName(sheet.name, `Sheet${idx + 1}`);
    let name = base;
    let counter = 2;
    while (usedNames.has(name)) {
      base = base.slice(0, 27);
      name = `${base} ${counter}`;
      counter += 1;
    }
    usedNames.add(name);
    return { ...sheet, name };
  });

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    safeSheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `</Types>`;

  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`;

  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const core =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${escapeXml(options.title ?? 'Excel Workbench')}</dc:title>` +
    `<dc:creator>${escapeXml(options.creator ?? 'پایگاه جامع پرسنل')}</dc:creator>` +
    `<cp:lastModifiedBy>${escapeXml(options.creator ?? 'پایگاه جامع پرسنل')}</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>` +
    `</cp:coreProperties>`;

  const app =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
    `<Application>Microsoft Excel</Application><DocSecurity>0</DocSecurity></Properties>`;

  const workbook =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<workbookPr defaultThemeVersion="166925" date1904="false"/>` +
    `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000" activeTab="0"/></bookViews>` +
    `<sheets>` +
    safeSheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}"${
            s.hidden ? ' state="hidden"' : ''
          } r:id="rId${i + 1}"/>`
      )
      .join('') +
    `</sheets>` +
    `<calcPr calcId="191029" fullCalcOnLoad="1" forceFullCalc="1" iterate="0"/>` +
    `</workbook>`;

  const workbookRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    safeSheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(rootRels) },
    { name: 'docProps/core.xml', data: encoder.encode(core) },
    { name: 'docProps/app.xml', data: encoder.encode(app) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRels) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml()) },
    ...safeSheets.map((sheet, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encoder.encode(sheetXml(sheet, i)),
    })),
  ];

  return buildZipStore(entries);
}

export function downloadXlsx(
  bytes: Uint8Array,
  filename: string
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadCsv(rows: ReadonlyArray<ReadonlyArray<string | number>>, filename: string): void {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? '');
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(',')
    )
    .join('\r\n');
  // BOM keeps Persian text readable in Excel on Windows
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
