// Penulis .xlsx kecil untuk template berformat: warna, dropdown, baris beku. Pustaka xlsx yang dipakai
// aplikasi tidak menulis warna maupun dropdown; di sini hanya pembungkus zip-nya (CFB) yang digunakan.
import * as XLSX from 'xlsx';

const NS = 'http://schemas.openxmlformats.org';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const columnName = (i) => XLSX.utils.encode_col(i);

/** Kumpulkan gaya unik menjadi styles.xml; kembalikan nomor gaya untuk tiap sel. */
function styleSheet() {
  const fonts = ['<font><sz val="11"/><name val="Arial"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const formats = [];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const dxfs = [];
  const add = (list, xml) => {
    const at = list.indexOf(xml);
    return at >= 0 ? at : list.push(xml) - 1;
  };
  const solid = (color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  return {
    id({ bold, italic, size = 11, color = '1F2933', fill, border, format, wrap, align, valign = 'center' } = {}) {
      const font = add(fonts, `<font>${bold ? '<b/>' : ''}${italic ? '<i/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Arial"/></font>`);
      const fillId = fill ? add(fills, solid(fill)) : 0;
      const side = (name) => `<${name} style="thin"><color rgb="FF${border}"/></${name}>`;
      const borderId = border ? add(borders, `<border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border>`) : 0;
      const numFmt = !format ? 0 : format === '@' ? 49 : 164 + add(formats, format);
      return add(xfs, `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="${valign}"${align ? ` horizontal="${align}"` : ''}${wrap ? ' wrapText="1"' : ''}/></xf>`);
    },
    highlight: (fill) => add(dxfs, `<dxf><fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor rgb="FF${fill}"/></patternFill></fill></dxf>`),
    xml() {
      const list = (tag, items) => `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
      return `${HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">`
        + (formats.length ? list('numFmts', formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)) : '')
        + list('fonts', fonts) + list('fills', fills) + list('borders', borders)
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' + list('cellXfs', xfs)
        + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' + list('dxfs', dxfs) + '</styleSheet>';
    },
  };
}

function validationXml({ range, type, operator, f1, f2, strict, title, message }) {
  const attrs = [
    `type="${type}"`, operator && `operator="${operator}"`, !strict && 'errorStyle="warning"', 'allowBlank="1"', 'showInputMessage="1"', strict !== null && 'showErrorMessage="1"',
    message && `errorTitle="${esc(title)}" error="${esc(message)}" promptTitle="${esc(title)}" prompt="${esc(message)}"`, `sqref="${range}"`,
  ].filter(Boolean).join(' ');
  return `<dataValidation ${attrs}><formula1>${esc(f1)}</formula1>${f2 === undefined ? '' : `<formula2>${esc(f2)}</formula2>`}</dataValidation>`;
}

function sheetXml(sheet, styles) {
  const row = ({ height, cells }, r) => `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.map((c, i) => {
    if (!c) return '';
    const ref = `r="${columnName(i)}${r + 1}" s="${styles.id(c.style)}"`;
    if (typeof c.value === 'number') return `<c ${ref}><v>${c.value}</v></c>`;
    return c.value ? `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${esc(c.value)}</t></is></c>` : `<c ${ref}/>`;
  }).join('')}</row>`;
  const { x = 0, y = 0 } = sheet.freeze ?? {};
  const pane = x || y ? `<pane${x ? ` xSplit="${x}"` : ''}${y ? ` ySplit="${y}"` : ''} topLeftCell="${columnName(x)}${y + 1}" activePane="${x && y ? 'bottomRight' : y ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
  const rules = sheet.highlights ?? [];
  const validations = sheet.validations ?? [];
  return `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView${sheet.gridLines === false ? ' showGridLines="0"' : ''} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>`
    + `<cols>${sheet.columns.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet.rows.map(row).join('')}</sheetData>${sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : ''}`
    + rules.map((h, i) => `<conditionalFormatting sqref="${h.range}"><cfRule type="expression" dxfId="${styles.highlight(h.fill)}" priority="${i + 1}"><formula>${esc(h.formula)}</formula></cfRule></conditionalFormatting>`).join('')
    + (validations.length ? `<dataValidations count="${validations.length}">${validations.map(validationXml).join('')}</dataValidations>` : '') + '</worksheet>';
}

/** sheets: [{ name, hidden, gridLines, columns: [lebar], rows: [{ height, cells: [{ value, style }] }], freeze, filter, validations, highlights }]. Nilai angka ditulis sebagai angka. */
export function writeStyledWorkbook(sheets) {
  const styles = styleSheet();
  const parts = sheets.map((s) => sheetXml(s, styles));
  const rel = `${NS}/officeDocument/2006/relationships`;
  const pkg = `${NS}/package/2006`;
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${mime}.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles.xml(),
    ...Object.fromEntries(parts.map((xml, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml])),
  };
  const zip = XLSX.CFB.utils.cfb_new();
  for (const [name, xml] of Object.entries(files)) XLSX.CFB.utils.cfb_add(zip, '/' + name, Buffer.from(xml, 'utf8'));
  return Buffer.from(XLSX.CFB.write(zip, { fileType: 'zip', type: 'buffer', compression: true }));
}
