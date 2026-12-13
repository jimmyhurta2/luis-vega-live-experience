import QRCode from 'qrcode';
import { InvoiceRecord } from '../models/concert.models';

/**
 * Genera y descarga una Factura Electrónica oficial en formato PNG de alta resolución (1100×1420),
 * incluyendo desglose fiscal (Subtotal, Cargo de Servicio, IVA 13%), código de control y QR fiscal.
 */
export async function downloadOfficialInvoicePng(invoice: InvoiceRecord): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1100;
  canvas.height = 1420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Fondo marfil/blanco limpio de factura formal
  ctx.fillStyle = '#fcfbf8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Encabezado oscuro premium
  ctx.fillStyle = '#0b0d15';
  ctx.fillRect(0, 0, canvas.width, 230);

  // Barra dorada decorativa
  ctx.fillStyle = '#f5b041';
  ctx.fillRect(0, 230, canvas.width, 8);

  // Datos del emisor (izquierda)
  ctx.fillStyle = '#f5b041';
  ctx.font = '700 16px Inter, sans-serif';
  ctx.fillText('FACTURA ELECTRÓNICA AUTOMATIZADA', 60, 68);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 32px Georgia, serif';
  ctx.fillText(invoice.issuer.name, 60, 114);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '400 17px Inter, sans-serif';
  ctx.fillText(`NIT Emisor: ${invoice.issuer.nit}`, 60, 152);
  ctx.fillText(invoice.issuer.address, 60, 180);

  // Número de factura y estado (derecha)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 34px monospace';
  ctx.fillText(invoice.invoiceNumber, 1040, 106);

  ctx.fillStyle = invoice.status === 'EMITIDA' ? '#34d399' : '#f87171';
  ctx.font = '700 18px Inter, sans-serif';
  ctx.fillText(`ESTADO: ${invoice.status}`, 1040, 144);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 16px monospace';
  ctx.fillText(`Orden: ${invoice.orderId}`, 1040, 178);
  ctx.textAlign = 'left';

  // Bloque de datos del cliente
  ctx.fillStyle = '#f4f2ec';
  ctx.fillRect(60, 280, 980, 165);
  ctx.strokeStyle = '#e5e0d5';
  ctx.lineWidth = 2;
  ctx.strokeRect(60, 280, 980, 165);

  const drawMeta = (label: string, val: string, x: number, y: number) => {
    ctx.fillStyle = '#71717a';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.fillText(label.toUpperCase(), x, y);
    ctx.fillStyle = '#09090b';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(val, x, y + 28);
  };

  drawMeta('Razón Social / Cliente', invoice.customer.billingName, 88, 320);
  drawMeta('NIT / CI', invoice.customer.taxId, 680, 320);
  drawMeta('Correo Electrónico', invoice.customer.email, 88, 392);
  drawMeta(
    'Fecha de Emisión',
    new Date(invoice.issuedAt).toLocaleString('es-ES'),
    680,
    392
  );

  // Tabla de conceptos
  let y = 505;
  ctx.fillStyle = '#0b0d15';
  ctx.fillRect(60, y, 980, 48);

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 15px Inter, sans-serif';
  ctx.fillText('DESCRIPCIÓN DEL SERVICIO / ENTRADA', 84, y + 30);
  ctx.fillText('CANT.', 720, y + 30);
  ctx.textAlign = 'right';
  ctx.fillText('P. UNITARIO', 895, y + 30);
  ctx.fillText('IMPORTE', 1020, y + 30);
  ctx.textAlign = 'left';

  y += 48;
  invoice.items.forEach((item, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8f7f3';
    ctx.fillRect(60, y, 980, 56);
    ctx.strokeStyle = '#e7e5e4';
    ctx.beginPath();
    ctx.moveTo(60, y + 56);
    ctx.lineTo(1040, y + 56);
    ctx.stroke();

    ctx.fillStyle = '#18181b';
    ctx.font = '500 17px Inter, sans-serif';
    const desc =
      item.description.length > 58 ? `${item.description.slice(0, 56)}…` : item.description;
    ctx.fillText(desc, 84, y + 34);
    ctx.fillText(String(item.quantity), 738, y + 34);

    ctx.textAlign = 'right';
    ctx.font = '500 17px monospace';
    ctx.fillText(`$${item.unitPrice.toFixed(2)}`, 895, y + 34);
    ctx.fillText(`$${item.amount.toFixed(2)}`, 1020, y + 34);
    ctx.textAlign = 'left';

    y += 56;
  });

  // Resumen financiero + QR fiscal
  const summaryY = Math.max(y + 42, 920);

  // QR Fiscal a la izquierda
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(
    qrCanvas,
    JSON.stringify({
      inv: invoice.invoiceNumber,
      nit: invoice.issuer.nit,
      clientNit: invoice.customer.taxId,
      total: invoice.total,
      ctrl: invoice.controlCode,
      auth: invoice.authorizationCode,
      status: invoice.status,
    }),
    { width: 210, margin: 1 }
  );
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(60, summaryY, 230, 230);
  ctx.strokeStyle = '#d4d4d8';
  ctx.strokeRect(60, summaryY, 230, 230);
  ctx.drawImage(qrCanvas, 70, summaryY + 10, 210, 210);

  ctx.fillStyle = '#52525b';
  ctx.font = '600 14px monospace';
  ctx.fillText(`CÓDIGO CONTROL: ${invoice.controlCode}`, 60, summaryY + 260);
  ctx.fillText(`AUTORIZACIÓN: ${invoice.authorizationCode}`, 60, summaryY + 286);
  ctx.fillText(`MÉTODO PAGO: ${invoice.paymentMethodLabel}`, 60, summaryY + 312);

  // Totales a la derecha
  const drawTotalRow = (label: string, val: string, rowY: number, bold = false) => {
    ctx.fillStyle = bold ? '#09090b' : '#52525b';
    ctx.font = bold ? '700 22px Inter, sans-serif' : '500 18px Inter, sans-serif';
    ctx.fillText(label, 580, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = bold ? '#b45309' : '#18181b';
    ctx.font = bold ? '700 26px monospace' : '600 18px monospace';
    ctx.fillText(val, 1040, rowY);
    ctx.textAlign = 'left';
  };

  drawTotalRow('Subtotal Entradas', `$${invoice.subtotal.toFixed(2)} ${invoice.currency}`, summaryY + 42);
  drawTotalRow('Cargo de Servicio (5%)', `$${invoice.serviceFee.toFixed(2)} ${invoice.currency}`, summaryY + 86);
  drawTotalRow(
    `IVA (${Math.round(invoice.taxRate * 100)}%)`,
    `$${invoice.taxAmount.toFixed(2)} ${invoice.currency}`,
    summaryY + 130
  );

  ctx.fillStyle = '#d4d4d8';
  ctx.fillRect(580, summaryY + 158, 460, 2);

  drawTotalRow('TOTAL FACTURADO', `$${invoice.total.toFixed(2)} ${invoice.currency}`, summaryY + 206, true);

  // Pie de página legal
  ctx.fillStyle = '#71717a';
  ctx.font = '400 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'Documento fiscal emitido automáticamente por el sistema de ticketing 3D · Válido para control tributario y verificación de acceso.',
    550,
    1365
  );

  const link = document.createElement('a');
  link.download = `${invoice.invoiceNumber}-${invoice.orderId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
