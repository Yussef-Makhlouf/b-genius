const path = require('path');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const bidi = require('bidi-js')();
const config = require('./config');
const { ageOf, label, formatDateTime } = require('./requests');

const NAVY = '#226fb4';
const INK = '#071428';
const MUTED = '#5d6f84';
const LINE = '#d9e5f1';

const T = {
  ar: {
    title: 'طلبات التسجيل', count: 'عدد الطلبات', generated: 'تاريخ الاستخراج', page: 'صفحة', empty: 'لا توجد طلبات',
    n: 'م', createdAt: 'تاريخ الطلب', status: 'الحالة', fullname: 'الاسم الكامل', gender: 'الجنس', dob: 'تاريخ الميلاد', age: 'العمر',
    nationality: 'الجنسية', contact_no: 'رقم التواصل', email: 'البريد الإلكتروني', interests: 'مهتم بـ', message: 'الرسالة', notes: 'ملاحظات الفريق',
    terms: 'قبول الشروط', yes: 'نعم', no: 'لا', lang: 'لغة الطلب', ar: 'العربية', en: 'الإنجليزية', years: 'سنة',
  },
  en: {
    title: 'Registration requests', count: 'Requests', generated: 'Exported', page: 'Page', empty: 'No requests',
    n: '#', createdAt: 'Received', status: 'Status', fullname: 'Full name', gender: 'Gender', dob: 'Date of birth', age: 'Age',
    nationality: 'Nationality', contact_no: 'Contact no.', email: 'Email', interests: 'Interested in', message: 'Message', notes: 'Team notes',
    terms: 'Accepted terms', yes: 'Yes', no: 'No', lang: 'Form language', ar: 'Arabic', en: 'English', years: 'years',
  },
};

function toRow(r, index, lang) {
  const t = T[lang];
  return {
    n: index + 1,
    createdAt: formatDateTime(r.createdAt),
    status: label('status', r.status, lang),
    fullname: r.fullname,
    gender: label('gender', r.gender, lang),
    dob: r.dob,
    age: ageOf(r.dob) ?? '',
    nationality: r.nationality,
    contact_no: r.contact_no,
    email: r.email,
    interests: (r.interests || []).map((i) => label('interest', i, lang)).join(lang === 'ar' ? '، ' : ', '),
    message: r.message || '',
    notes: r.notes || '',
    terms: r.terms ? t.yes : t.no,
    lang: r.lang ? t[r.lang] : '',
  };
}

async function toExcel(requests, lang) {
  const t = T[lang];
  const widths = {
    n: 6, createdAt: 18, status: 14, fullname: 28, gender: 10, dob: 14, age: 8, nationality: 16, contact_no: 20,
    email: 32, interests: 38, message: 48, notes: 36, terms: 18, lang: 14,
  };
  const keys = Object.keys(widths);
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(t.title, {
    views: [{ state: 'frozen', ySplit: 1, rightToLeft: lang === 'ar' }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.columns = keys.map((key) => ({ key, header: t[key], width: widths[key] }));
  requests.forEach((r, i) => sheet.addRow(toRow(r, i, lang)));

  const align = lang === 'ar' ? 'right' : 'left';
  sheet.eachRow((row, number) => {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: 'top', horizontal: align, wrapText: true, readingOrder: lang === 'ar' ? 2 : 1 };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFD9E5F1' } } };
      if (number === 1) {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF226FB4' } };
        cell.alignment.vertical = 'middle';
      }
    });
  });
  sheet.getRow(1).height = 26;
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: keys.length } };
  return Buffer.from(await book.xlsx.writeBuffer());
}

/* PDFKit shapes Arabic but does not order mixed Arabic/Latin lines, so each
   line is split into bidi runs here and drawn run by run in visual order. */
const ISOLATES = /[\u2066-\u2069]/;
const ltr = (text) => `\u2066${text}\u2069`; // dates and numbers
const auto = (text) => `\u2068${text}\u2069`; // customer text inside our own
// Customer text takes the direction of its first letter, and left-to-right for phones and dates.
const directionOf = (text) => (/^[^A-Za-z\u00C0-\u024F\u0600-\u06FF]*[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr');

function visualRuns(line, dir) {
  const { levels } = bidi.getEmbeddingLevels(line, dir);
  const runs = [];
  for (let i = 0; i < line.length; i += 1) {
    if (ISOLATES.test(line[i])) continue;
    const last = runs[runs.length - 1];
    if (last && last.level === levels[i]) last.text += line[i];
    else runs.push({ level: levels[i], text: line[i] });
  }
  const max = Math.max(0, ...runs.map((r) => r.level));
  for (let level = max; level >= 1; level -= 1) {
    for (let i = 0; i < runs.length; i += 1) {
      if (runs[i].level < level) continue;
      let end = i;
      while (end < runs.length && runs[end].level >= level) end += 1;
      runs.splice(i, end - i, ...runs.slice(i, end).reverse());
      i = end;
    }
  }
  return runs.flatMap(({ level, text }) => {
    if (level % 2 === 0) return [text];
    // Pure punctuation has no script, so PDFKit would leave it left-to-right.
    if (/[\u0600-\u06FF]/.test(text)) return [text.replace(/[()[\]{}<>«»]/g, (c) => bidi.getMirroredCharacter(c) || c)];
    return [[...text].reverse().map((c) => bidi.getMirroredCharacter(c) || c).join('')];
  });
}

function textTools(doc, dir) {
  const opts = { features: [], lineBreak: false };
  // Shaping is the slow part of a large export, so measured widths are kept.
  const measured = new Map();
  const width = (s) => {
    const shown = s.replace(/[\u2066-\u2069]/g, '');
    if (!shown) return 0;
    const key = `${doc._font.name}|${doc._fontSize}|${shown}`;
    if (!measured.has(key)) measured.set(key, doc.widthOfString(shown, { features: [] }));
    return measured.get(key);
  };

  function wrapLines(text, max) {
    const lines = [];
    const space = width(' ');
    for (const paragraph of String(text).replace(/\t/g, ' ').split(/\r?\n/)) {
      let line = '';
      let used = 0;
      for (let word of paragraph.split(' ')) {
        while (width(word) > max) {
          let cut = word.length - 1;
          while (cut > 1 && width(word.slice(0, cut)) > max) cut -= 1;
          if (line) { lines.push(line); line = ''; used = 0; }
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        const size = width(word);
        if (line && used + space + size > max) { lines.push(line); line = word; used = size; }
        else { used += (line ? space : 0) + size; line = line ? `${line} ${word}` : word; }
      }
      lines.push(line);
    }
    return lines;
  }

  function drawLine(line, x, y, max, align = dir === 'rtl' ? 'right' : 'left', base = dir) {
    const runs = visualRuns(line, base);
    const total = runs.reduce((sum, run) => sum + width(run), 0);
    let cursor = align === 'right' ? x + max - total : x;
    for (const run of runs) {
      doc.text(run, cursor, y, opts);
      cursor += width(run);
    }
  }
  return { wrapLines, drawLine, width };
}

async function toPdf(requests, lang) {
  const t = T[lang];
  const rtl = lang === 'ar';
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `BGenius Center - ${T.en.title}` } });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('regular', path.join(config.root, 'fonts', 'Changa_400Regular.ttf'));
  doc.registerFont('bold', path.join(config.root, 'fonts', 'Changa_600SemiBold.ttf'));
  const { wrapLines, drawLine, width } = textTools(doc, rtl ? 'rtl' : 'ltr');

  const M = 40;
  const W = doc.page.width - M * 2;
  const BOTTOM = doc.page.height - 48;
  const LH = 16;
  // Mirrors a box horizontally for Arabic.
  const at = (offset, w) => (rtl ? M + W - offset - w : M + offset);
  const write = (font, size, color) => doc.font(font).fontSize(size).fillColor(color);
  let y;

  // Header on the first page only
  doc.rect(0, 0, doc.page.width, 92).fill(NAVY);
  doc.image(path.join(config.root, 'images', 'logo-white-sm.png'), at(0, 118), 23, { width: 118 });
  write('bold', 17, '#ffffff');
  drawLine(t.title, at(W - 300, 300), 20, 300, rtl ? 'left' : 'right');
  write('regular', 9.5, '#ffffff');
  drawLine(`${t.count}: ${requests.length}   ·   ${t.generated}: ${ltr(formatDateTime(new Date()))}`, at(W - 300, 300), 50, 300, rtl ? 'left' : 'right');
  y = 112;

  const LABEL = 84;
  const COL = (W - 24) / 2;

  function measureFields(row) {
    const field = (key, value, max) => { write('regular', 10, INK); return { key, base: directionOf(value), lines: wrapLines(value || '—', max - LABEL) }; };
    const pairs = [
      ['contact_no', 'email'], ['gender', 'nationality'], ['dob', 'age'], ['terms', 'lang'],
    ].map((pair) => pair.map((key) => field(key, key === 'age' && row.age !== '' ? `${row.age} ${t.years}` : String(row[key]), COL)));
    const full = [field('interests', row.interests, W), field('message', row.message, W), field('notes', row.notes, W)];
    return { pairs, full };
  }

  function newPage() { doc.addPage(); y = 40; }

  function drawField({ key, lines, base }, offset, w, top) {
    write('regular', 9, MUTED);
    drawLine(t[key], at(offset, LABEL), top + 0.7, LABEL);
    write('regular', 10, INK);
    lines.forEach((line, i) => drawLine(line, at(offset + LABEL, w - LABEL), top + i * LH, w - LABEL, undefined, base));
  }

  if (!requests.length) { write('regular', 12, MUTED); drawLine(t.empty, M, y, W); }

  for (const [index, request] of requests.entries()) {
    // Let the site answer other visitors during a large export.
    if (index % 20 === 19) await new Promise(setImmediate);
    const row = toRow(request, index, lang);
    const { pairs, full } = measureFields(row);
    const pairHeights = pairs.map((p) => Math.max(...p.map((f) => f.lines.length)) * LH + 3);
    const total = 38 + pairHeights.reduce((a, b) => a + b, 0) + full.reduce((a, f) => a + f.lines.length * LH + 3, 0) + 16;
    // Keep a request together unless it is longer than a whole page.
    if (y + total > BOTTOM && (total < BOTTOM - 40 || y > BOTTOM - 160)) newPage();

    write('regular', 9.5, MUTED);
    const metaText = `${ltr(row.createdAt)}   ·   ${row.status}`;
    const metaWidth = width(metaText) + 4;
    drawLine(metaText, at(W - metaWidth, metaWidth), y + 4, metaWidth, rtl ? 'left' : 'right');
    write('bold', 13, NAVY);
    const heading = wrapLines(`${row.n}. ${auto(row.fullname)}`, W - metaWidth - 16);
    drawLine(heading[0] + (heading.length > 1 ? '…' : ''), at(0, W - metaWidth - 16), y, W - metaWidth - 16);
    y += 26;

    pairs.forEach((pair, i) => {
      if (y + pairHeights[i] > BOTTOM) newPage();
      drawField(pair[0], 0, COL, y);
      drawField(pair[1], COL + 24, COL, y);
      y += pairHeights[i];
    });
    for (const f of full) {
      let rest = f.lines;
      let first = true;
      while (rest.length) {
        if (y + LH > BOTTOM) newPage();
        const fit = Math.max(1, Math.floor((BOTTOM - y) / LH));
        const part = rest.slice(0, fit);
        if (first) drawField({ ...f, lines: part }, 0, W, y);
        else { write('regular', 10, INK); part.forEach((line, i) => drawLine(line, at(LABEL, W - LABEL), y + i * LH, W - LABEL, undefined, f.base)); }
        y += part.length * LH;
        rest = rest.slice(fit);
        first = false;
      }
      y += 3;
    }
    y += 6;
    doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.75).strokeColor(LINE).stroke();
    y += 12;
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i += 1) {
    doc.switchToPage(i);
    write('regular', 8.5, MUTED);
    drawLine(`${t.page} ${ltr(`${i + 1} / ${count}`)}`, M, doc.page.height - 32, W);
    drawLine('bgenius-centerkw.com', M, doc.page.height - 32, W, rtl ? 'left' : 'right');
  }
  doc.end();
  return done;
}

module.exports = { toExcel, toPdf };
