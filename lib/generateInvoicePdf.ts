import PDFDocument from 'pdfkit';

export interface InvoicePdfItem {
  name: string;
  durationValue: number;
  durationType: string;
  startDate: Date | string;
  expiryDate: Date | string;
  pricePaid: number;
}

export interface InvoicePdfData {
  orderNumber: string;
  invoiceDate: Date | string;
  billTo: { name: string; email: string; phone?: string };
  items: InvoicePdfItem[];
  total: number;
}

function fmt(d: Date | string) {
  return new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export async function generateInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width - 100; // usable width
    const navy = '#0f172a';
    const muted = '#64748b';
    const border = '#e2e8f0';

    // ── Header band ─────────────────────────────────────────────────────────
    doc.rect(0, 0, doc.page.width, 90).fill(navy);
    doc.fontSize(20).fillColor('#ffffff').font('Helvetica-Bold')
      .text('PRISTINE GAZE', 50, 32);
    doc.fontSize(9).fillColor('#94a3b8').font('Helvetica')
      .text('pristinegaze.com.au  ·  support@pristinegaze.com.au', 50, 58);

    // TAX INVOICE badge (top right)
    doc.fontSize(18).fillColor('#ffffff').font('Helvetica-Bold')
      .text('TAX INVOICE', 0, 36, { align: 'right', width: doc.page.width - 50 });

    doc.moveDown(0);
    doc.y = 110;

    // ── Invoice meta ────────────────────────────────────────────────────────
    doc.fontSize(9).fillColor(muted).font('Helvetica');
    const metaLeft = 50;
    const metaRight = 320;

    doc.text('Invoice #', metaLeft, 112);
    doc.fillColor(navy).font('Helvetica-Bold').text(data.orderNumber, metaLeft + 70, 112);
    doc.fillColor(muted).font('Helvetica').text('Date', metaLeft, 128);
    doc.fillColor(navy).font('Helvetica-Bold').text(fmt(data.invoiceDate), metaLeft + 70, 128);

    // Bill To / From
    doc.fillColor(muted).font('Helvetica').fontSize(8)
      .text('BILL TO', metaRight, 112);
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(10)
      .text(data.billTo.name || '—', metaRight, 124);
    doc.fillColor(muted).font('Helvetica').fontSize(9)
      .text(data.billTo.email || '—', metaRight, 138);
    if (data.billTo.phone) {
      doc.text(data.billTo.phone, metaRight, 150);
    }

    const fromX = metaRight + 160;
    doc.fillColor(muted).font('Helvetica').fontSize(8)
      .text('FROM', fromX, 112);
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(10)
      .text('PristineGaze Pty Ltd', fromX, 124);
    doc.fillColor(muted).font('Helvetica').fontSize(9)
      .text('470 St Kilda Rd, Melbourne VIC 3004', fromX, 138)
      .text('ABN 66 680 815 678', fromX, 150);

    // ── Divider ─────────────────────────────────────────────────────────────
    const divY = 175;
    doc.moveTo(50, divY).lineTo(50 + W, divY).strokeColor(border).lineWidth(1).stroke();

    // ── Table header ────────────────────────────────────────────────────────
    const col = { desc: 50, dur: 290, period: 390, price: 490 };
    const thY = divY + 10;
    doc.rect(50, thY, W, 20).fill('#f8fafc');
    doc.fillColor(muted).font('Helvetica-Bold').fontSize(8)
      .text('DESCRIPTION', col.desc + 4, thY + 6)
      .text('DURATION', col.dur, thY + 6)
      .text('PERIOD', col.period, thY + 6)
      .text('AMOUNT', col.price, thY + 6, { width: 55, align: 'right' });

    // ── Table rows ───────────────────────────────────────────────────────────
    let rowY = thY + 24;
    for (const item of data.items) {
      const period = `${fmt(item.startDate)} – ${fmt(item.expiryDate)}`;
      const rowH = 22;
      doc.fillColor(navy).font('Helvetica').fontSize(9)
        .text(item.name || '—', col.desc + 4, rowY, { width: col.dur - col.desc - 8 })
        .text(`${item.durationValue} ${item.durationType}`, col.dur, rowY)
        .text(period, col.period, rowY, { width: 95, fontSize: 8 });
      doc.font('Helvetica-Bold')
        .text(`A$${item.pricePaid.toFixed(2)}`, col.price, rowY, { width: 55, align: 'right' });
      rowY += rowH;
      doc.moveTo(50, rowY).lineTo(50 + W, rowY).strokeColor(border).lineWidth(0.5).stroke();
      rowY += 1;
    }

    // ── Totals ───────────────────────────────────────────────────────────────
    const gst = data.total / 11;
    const sub = data.total - gst;
    rowY += 8;
    const totX = col.price - 100;

    [[`Subtotal (excl. GST)`, `A$${sub.toFixed(2)}`], [`GST (10%)`, `A$${gst.toFixed(2)}`]]
      .forEach(([label, val]) => {
        doc.fillColor(muted).font('Helvetica').fontSize(9).text(label, totX, rowY, { width: 100 });
        doc.fillColor(navy).font('Helvetica').text(val, col.price, rowY, { width: 55, align: 'right' });
        rowY += 16;
      });

    // Grand total row
    doc.rect(totX - 4, rowY - 2, W - totX + 54 + 4, 20).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10)
      .text('TOTAL', totX, rowY + 4, { width: 100 })
      .text(`A$${data.total.toFixed(2)}`, col.price, rowY + 4, { width: 55, align: 'right' });

    rowY += 32;

    // PAID stamp
    doc.save();
    doc.rotate(-20, { origin: [doc.page.width / 2, rowY] });
    doc.fontSize(48).fillColor('#16a34a').font('Helvetica-Bold').opacity(0.15)
      .text('PAID', doc.page.width / 2 - 80, rowY - 10);
    doc.restore();
    doc.opacity(1);

    rowY += 60;

    // ── Footer ───────────────────────────────────────────────────────────────
    doc.moveTo(50, rowY).lineTo(50 + W, rowY).strokeColor(border).lineWidth(1).stroke();
    rowY += 10;
    doc.fillColor(muted).font('Helvetica').fontSize(7.5)
      .text('By receiving this invoice, you agree to Pristine Gaze Pty Ltd\'s Terms and Conditions & Privacy Policy.', 50, rowY, { width: W })
      .text('Questions? Contact support@pristinegaze.com.au | +61 489 990 844', 50, rowY + 14, { width: W })
      .text('THANK YOU FOR YOUR BUSINESS!', 50, rowY + 26, { width: W, align: 'center' });

    doc.end();
  });
}
