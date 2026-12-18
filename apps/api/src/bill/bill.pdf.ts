// Vẽ bill giao hàng A4 dọc, 2 cột × 5 hàng, viền nét đứt; ô dư in bill trống. Nội dung từ buildBills (@qlbh/shared).
import type { BillData } from '@qlbh/shared';
import { join } from 'path';
import PDFDocument from 'pdfkit';

const FONTS = join(__dirname, '../../assets/fonts'); // src/bill hoặc dist/bill → apps/api/assets/fonts
const MM = 72 / 25.4;
const MARGIN = 8 * MM;
const PAD = 3 * MM;
const COLS = 2;
const ROWS = 5;
export const BILLS_PER_PAGE = COLS * ROWS;
const CW = (595.28 - 2 * MARGIN) / COLS;
const CH = (841.89 - 2 * MARGIN) / ROWS;
const QR_SHARE = 0.4; // phần phải thân bill dành cho QR (add-vietqr-payment)
const FOOT = ['CK ghi giúp em số căn nhé ^-^', 'Em cảm ơn các bác đã tin tưởng ủng hộ ạ!'];

type Doc = PDFKit.PDFDocument;

/** Dòng chấm để ghi tay, nằm ở chân dòng chữ bắt đầu tại y. */
function dots(doc: Doc, x1: number, x2: number, y: number) {
  const base = y + doc.currentLineHeight() - 2;
  doc.save().lineWidth(0.6).dash(0.6, { space: 2 }).moveTo(x1, base).lineTo(x2, base).stroke().restore();
}

function right(doc: Doc, text: string, xRight: number, y: number) {
  doc.text(text, xRight - doc.widthOfString(text), y, { lineBreak: false });
}

function drawBill(doc: Doc, x0: number, y0: number, shopName: string, b?: BillData) {
  doc.save().lineWidth(0.5).dash(3, { space: 2 }).rect(x0, y0, CW, CH).stroke().restore();
  const x = x0 + PAD;
  const w = CW - 2 * PAD;
  const xr = x + w;
  let y = y0 + PAD;

  // Đầu bill: ca trái, nhãn ship phải, 15pt đậm, gạch dưới đậm.
  doc.font('B').fontSize(15);
  const hh = doc.currentLineHeight();
  if (b) {
    doc.text(b.slotText, x, y, { lineBreak: false });
    if (b.shipLabel) right(doc, b.shipLabel, xr, y);
  } else {
    doc.text('Ca', x, y, { lineBreak: false });
    dots(doc, x + doc.widthOfString('Ca') + 4, x + w * 0.45, y);
    const ship = 'Ship';
    doc.text(ship, xr - w * 0.35, y, { lineBreak: false });
    dots(doc, xr - w * 0.35 + doc.widthOfString(ship) + 4, xr, y);
  }
  y += hh + 1;
  doc.save().lineWidth(1.5).moveTo(x, y).lineTo(xr, y).stroke().restore();
  y += 3;

  // Dòng 2: FB Shop trái, mã đơn đậm phải.
  doc.font('B').fontSize(9.5);
  const code = `Mã: ${b ? b.code : ''}`;
  const codeW = b ? doc.widthOfString(code) : w * 0.45;
  if (b) right(doc, code, xr, y);
  else {
    doc.text(code, xr - codeW, y, { lineBreak: false });
    dots(doc, xr - codeW + doc.widthOfString(code) + 3, xr, y);
  }
  doc.font('R').fontSize(9.5);
  const l2 = doc.currentLineHeight();
  doc.text(`FB Shop: ${shopName}`, x, y, { width: w - codeW - 6, height: l2, ellipsis: true });
  y += l2 + 3;

  // Chân bill (vẽ trước để biết chỗ còn lại cho thân).
  doc.fontSize(8.5);
  const fh = doc.currentLineHeight();
  const footTop = y0 + CH - PAD - 2 * fh;
  doc.font('BI').text(FOOT[0], x, footTop, { lineBreak: false });
  doc.font('R').text(FOOT[1], x, footTop + fh, { lineBreak: false });

  // Thân trái; phần phải (QR_SHARE) để trống cho QR.
  const bw = w * (1 - QR_SHARE) - 4;
  const bottom = footTop - 2;
  if (!b) {
    doc.fontSize(10);
    const lh = doc.currentLineHeight() + 1.5;
    for (const label of ['Mặt hàng:', '', 'FB đặt:', 'Căn/Tòa:', 'Số tiền:', 'Ghi chú:']) {
      if (y + lh > bottom) break;
      doc.font('B').text(label, x, y, { lineBreak: false });
      dots(doc, x + (label ? doc.widthOfString(label) + 3 : 0), x + bw, y);
      y += lh;
    }
    return;
  }
  const rowsOf = (items: string[]): [string, string, boolean?][] => [
    ['Mặt hàng: ', items.join('\n')],
    ['FB đặt: ', b.customer],
    ['Căn/Tòa: ', b.place],
    ['Số tiền: ', b.total, true],
    ['Ghi chú: ', b.note],
  ];
  const height = (rows: [string, string, boolean?][], s: number) =>
    rows.reduce((h, [l, v, big]) => h + doc.font(big ? 'B' : 'R').fontSize(big ? s + 3 : s).heightOfString(l + v, { width: bw }), 0);
  // Cỡ chữ thân giảm dần tới 8pt cho vừa; vẫn dư thì gộp các món cuối thành "… +N món", rồi cắt dòng cuối bằng "…".
  let size = 10;
  let rows = rowsOf(b.items);
  while (size > 8 && height(rows, size) > bottom - y) size -= 0.5;
  for (let k = b.items.length - 1; k > 0 && height(rows, size) > bottom - y; k--) rows = rowsOf([...b.items.slice(0, k), `… +${b.items.length - k} món`]);
  for (const [label, value, big] of rows) {
    const left = bottom - y;
    doc.font('B').fontSize(size);
    if (left < doc.currentLineHeight()) break;
    doc.text(label, x, y, { width: bw, height: left, ellipsis: true, continued: true });
    doc.font(big ? 'B' : 'R').fontSize(big ? size + 3 : size).text(value || ' ');
    y = doc.y;
  }
}

/** PDF bill; ô dư ở trang cuối là bill trống. compress=false để test đọc được cấu trúc trang. */
export function renderBillsPdf(bills: BillData[], shopName: string, opts: { compress?: boolean } = {}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, compress: opts.compress ?? true, info: { Title: 'Bill giao hàng' } });
  for (const [k, f] of [['R', 'Regular'], ['B', 'Bold'], ['BI', 'BoldItalic']]) doc.registerFont(k, join(FONTS, `Roboto-${f}.ttf`));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const pages = Math.max(1, Math.ceil(bills.length / BILLS_PER_PAGE));
  for (let p = 0; p < pages; p++) {
    doc.addPage();
    doc.fillColor('black').strokeColor('black');
    for (let i = 0; i < BILLS_PER_PAGE; i++) {
      drawBill(doc, MARGIN + (i % COLS) * CW, MARGIN + Math.floor(i / COLS) * CH, shopName, bills[p * BILLS_PER_PAGE + i]);
    }
  }
  doc.end();
  return done;
}
