import { Linking, Share } from 'react-native';
import { WEB_ORIGIN } from '../api';

export interface MobileBillData {
  _id?: string;
  invoiceNumber: string;
  tableNumber?: string;
  customerName?: string;
  customerPhone?: string;
  items?: { nameSnapshot: string; priceSnapshot: number; qty: number; note?: string }[];
  hotel?: {
    name?: string;
    address?: string;
    phone?: string;
    gstin?: string;
    cgstRate?: number;
    sgstRate?: number;
  };
  hotelSnapshot?: MobileBillData['hotel'];
  subtotal: number;
  discount?: number;
  cgst?: number;
  sgst?: number;
  tax?: number;
  total: number;
  method?: string | null;
  paymentBreakdown?: {
    cash?: number;
    upi?: number;
  };
  paidAt?: string;
  createdAt?: string;
}

const fmt = (n?: number) => `₹${Number(n || 0).toFixed(2)}`;

export function getBillSlipUrl(invoiceNumber: string): string {
  return `${WEB_ORIGIN}/bill/${encodeURIComponent(invoiceNumber)}`;
}

export function normalizeWhatsappPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsappBillText(bill: MobileBillData): string {
  const hotelName = bill.hotelSnapshot?.name || bill.hotel?.name || 'AtithiFlow';
  const slipUrl = getBillSlipUrl(bill.invoiceNumber);
  const lines: string[] = [
    `*${hotelName}*`,
    `🧾 *Bill Invoice:* ${bill.invoiceNumber}`,
    bill.tableNumber ? `🍽️ *Table:* ${bill.tableNumber}` : '',
    bill.customerName ? `👤 *Guest:* ${bill.customerName}` : '',
    '',
  ].filter((x, idx) => idx === 3 || x !== '');

  if (bill.items && bill.items.length > 0) {
    lines.push('*Items:*');
    bill.items.forEach((item) => {
      const lineTotal = Number(item.priceSnapshot || 0) * Number(item.qty || 1);
      lines.push(`• ${item.qty}x ${item.nameSnapshot} — ${fmt(lineTotal)}`);
    });
    lines.push('');
  }

  lines.push(`Subtotal: ${fmt(bill.subtotal)}`);
  if ((bill.cgst || 0) > 0) lines.push(`CGST: ${fmt(bill.cgst || 0)}`);
  if ((bill.sgst || 0) > 0) lines.push(`SGST: ${fmt(bill.sgst || 0)}`);
  if ((bill.discount || 0) > 0) lines.push(`Discount: -${fmt(bill.discount || 0)}`);
  const splitNote =
    bill.method === 'SPLIT' && bill.paymentBreakdown
      ? `SPLIT (Cash ${fmt(bill.paymentBreakdown.cash || 0)} + UPI ${fmt(bill.paymentBreakdown.upi || 0)})`
      : bill.method || 'PAID';
  lines.push(`*Total Paid (${splitNote}): ${fmt(bill.total)}*`);
  lines.push('');
  lines.push(`View / Download Digital Bill:\n${slipUrl}`);
  lines.push('Thank you for dining with us!');

  return lines.filter((line, i, arr) => !(line === '' && arr[i - 1] === '')).join('\n');
}

export async function openWhatsappBill(bill: MobileBillData) {
  const text = buildWhatsappBillText(bill);
  const phone = normalizeWhatsappPhone(bill.customerPhone);
  const encoded = encodeURIComponent(text);
  const waUrl = phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;

  try {
    await Linking.openURL(waUrl);
  } catch {
    await Share.share({ message: text });
  }
}

export async function openBillSlipBrowser(invoiceNumber: string) {
  const url = getBillSlipUrl(invoiceNumber);
  await Linking.openURL(url);
}

export async function shareBillLink(bill: MobileBillData) {
  const url = getBillSlipUrl(bill.invoiceNumber);
  await Share.share({
    message: `Digital Bill ${bill.invoiceNumber} (${fmt(bill.total)}): ${url}`,
  });
}
