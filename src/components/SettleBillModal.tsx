import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { api } from '../api';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';
import {
  MobileBillData,
  openBillSlipBrowser,
  openWhatsappBill,
  shareBillLink,
} from '../utils/whatsappBill';

interface SettleBillModalProps {
  visible: boolean;
  onClose: () => void;
  sessionId: string | null;
  tableNumber: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
  mode?: 'admin' | 'waiter';
  onSettled?: (bill: MobileBillData) => void;
}

const fmt = (n?: number) => `₹${Number(n || 0).toFixed(2)}`;

export default function SettleBillModal({
  visible,
  onClose,
  sessionId,
  tableNumber,
  subtotal,
  cgst,
  sgst,
  total,
  mode = 'admin',
  onSettled,
}: SettleBillModalProps) {
  const { colors } = useAppTheme();
  const [method, setMethod] = useState<'UPI' | 'CASH' | 'SPLIT'>('UPI');
  const [cashAmount, setCashAmount] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [settledBill, setSettledBill] = useState<MobileBillData | null>(null);
  const [upiId, setUpiId] = useState('');
  const [hotelName, setHotelName] = useState('AtithiFlow');

  useEffect(() => {
    if (visible) {
      setMethod('UPI');
      setCashAmount('');
      setUpiAmount('');
      setDiscount('');
      setCustomerName('');
      setCustomerPhone('');
      setSettledBill(null);
      const infoPath = mode === 'waiter' ? '/waiter/payment-info' : '/admin/payment-info';
      api
        .get(infoPath)
        .then(({ data }) => {
          setUpiId(data?.upiId || '');
          setHotelName(data?.hotelName || 'AtithiFlow');
        })
        .catch(() => {});
    }
  }, [visible, sessionId, mode]);

  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const baseGross = subtotal + cgst + sgst > 0 ? subtotal + cgst + sgst : total;
  const discountVal = Math.max(0, Math.min(Number(discount) || 0, baseGross));
  const finalPayable = round2(Math.max(0, baseGross - discountVal));
  const isCounterLabel = /^counter/i.test(String(tableNumber || '').trim());
  const displayTableLabel = isCounterLabel ? tableNumber : `Table ${tableNumber}`;
  const splitUpiNum = round2(Math.max(0, Number(upiAmount) || 0));
  const qrPayableAmount = method === 'SPLIT' ? splitUpiNum : finalPayable;
  const upiPayUri =
    upiId && qrPayableAmount > 0
      ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(hotelName)}&am=${qrPayableAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(displayTableLabel)}`
      : '';

  const initSplitHalf = (targetTotal: number) => {
    const halfCash = round2(Math.floor((targetTotal / 2) * 100) / 100);
    const halfUpi = round2(Math.max(0, targetTotal - halfCash));
    setCashAmount(String(halfCash));
    setUpiAmount(String(halfUpi));
  };

  const handleCashSplitChange = (val: string) => {
    setCashAmount(val);
    const num = Math.max(0, Math.min(Number(val) || 0, finalPayable));
    setUpiAmount(String(round2(Math.max(0, finalPayable - num))));
  };

  const handleUpiSplitChange = (val: string) => {
    setUpiAmount(val);
    const num = Math.max(0, Math.min(Number(val) || 0, finalPayable));
    setCashAmount(String(round2(Math.max(0, finalPayable - num))));
  };

  const handleSettle = async () => {
    if (!sessionId) return;
    const cashNum = round2(Math.max(0, Number(cashAmount) || 0));
    const upiNum = round2(Math.max(0, Number(upiAmount) || 0));
    if (method === 'SPLIT' && Math.abs(round2(cashNum + upiNum) - finalPayable) > 0.05) {
      showToast(`Cash + UPI must equal ${fmt(finalPayable)}`, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint =
        mode === 'waiter' ? `/waiter/sessions/${sessionId}/settle` : `/admin/sessions/${sessionId}/settle`;
      const { data } = await api.post(endpoint, {
        method,
        discount: discountVal,
        ...(method === 'SPLIT' ? { cashAmount: cashNum, upiAmount: upiNum } : {}),
        customerPhone: customerPhone.trim(),
        customerName: customerName.trim(),
      });
      const bill: MobileBillData = data?.bill;
      setSettledBill(bill);
      showToast(`✅ Bill settled (${bill?.invoiceNumber || method})`, 'success');
      if (bill) onSettled?.(bill);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to settle bill', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                {settledBill ? 'Bill Settled' : `Close ${displayTableLabel}`}
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                {settledBill
                  ? `${settledBill.invoiceNumber} • Paid via ${settledBill.method}`
                  : 'Collect payment & share WhatsApp bill'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}>
              <Feather name="x" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          {!settledBill ? (
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                {baseGross > 0 && (
                  <View style={[styles.breakdownBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.labelTxt, { color: colors.textMuted }]}>Subtotal</Text>
                      <Text style={[styles.valTxt, { color: colors.text }]}>{fmt(subtotal)}</Text>
                    </View>
                    {(cgst + sgst) > 0 && (
                      <View style={styles.rowBetween}>
                        <Text style={[styles.labelTxt, { color: colors.textMuted }]}>CGST + SGST</Text>
                        <Text style={[styles.valTxt, { color: colors.text }]}>{fmt(cgst + sgst)}</Text>
                      </View>
                    )}
                    {discountVal > 0 && (
                      <View style={styles.rowBetween}>
                        <Text style={[styles.labelTxt, { color: '#16a34a' }]}>Discount</Text>
                        <Text style={[styles.valTxt, { color: '#16a34a' }]}>-{fmt(discountVal)}</Text>
                      </View>
                    )}
                    <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    <View style={styles.rowBetween}>
                      <Text style={[styles.totalLabel, { color: colors.text }]}>Payable Total</Text>
                      <Text style={[styles.totalVal, { color: colors.primary }]}>{fmt(finalPayable)}</Text>
                    </View>
                  </View>
                )}

                <View>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>PAYMENT METHOD</Text>
                  <View style={styles.methodRow}>
                    {([
                      { key: 'UPI', label: 'UPI / Online' },
                      { key: 'CASH', label: 'Cash' },
                      { key: 'SPLIT', label: 'Split' },
                    ] as const).map((m) => {
                      const active = method === m.key;
                      return (
                        <TouchableOpacity
                          key={m.key}
                          onPress={() => {
                            setMethod(m.key);
                            if (m.key === 'SPLIT') initSplitHalf(finalPayable);
                          }}
                          style={[
                            styles.methodBtn,
                            {
                              backgroundColor: active ? colors.primary : colors.surfaceAlt,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text style={[styles.methodText, { color: active ? '#fff' : colors.text }]}>{m.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {method === 'SPLIT' && (
                  <View style={{ backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 12, padding: 10, gap: 8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400e' }}>SPLIT CASH + UPI / ONLINE</Text>
                      <TouchableOpacity
                        onPress={() => initSplitHalf(finalPayable)}
                        style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#fcd34d', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#b45309' }}>50 / 50</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#78350f', marginBottom: 4 }}>CASH (₹)</Text>
                        <TextInput
                          value={cashAmount}
                          onChangeText={handleCashSplitChange}
                          keyboardType="numeric"
                          style={[styles.input, { backgroundColor: '#fff', borderColor: '#fde68a', color: '#0f172a' }]}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#78350f', marginBottom: 4 }}>UPI / ONLINE (₹)</Text>
                        <TextInput
                          value={upiAmount}
                          onChangeText={handleUpiSplitChange}
                          keyboardType="numeric"
                          style={[styles.input, { backgroundColor: '#fff', borderColor: '#fde68a', color: '#0f172a' }]}
                        />
                      </View>
                    </View>
                  </View>
                )}

                {(method === 'UPI' || (method === 'SPLIT' && qrPayableAmount > 0)) && (
                  upiPayUri ? (
                    <View style={[styles.qrBox, { backgroundColor: '#ecfdf5', borderColor: '#86efac' }]}>
                      <View style={styles.qrInner}>
                        <QRCode value={upiPayUri} size={130} backgroundColor="#ffffff" color="#0f172a" />
                      </View>
                      <Text style={styles.qrTitle}>Scan & Pay {fmt(qrPayableAmount)}</Text>
                      <Text style={styles.qrSub}>GPay • PhonePe • Paytm • UPI ({upiId})</Text>
                    </View>
                  ) : (
                    <View style={[styles.qrTipBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                      <Text style={[styles.qrTipTxt, { color: colors.textMuted }]}>
                        Tip: Add Hotel UPI ID in Settings to show exact-amount payment scanner here.
                      </Text>
                    </View>
                  )
                )}

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>DISCOUNT (₹)</Text>
                    <TextInput
                      value={discount}
                      onChangeText={setDiscount}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor="#94a3b8"
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>GUEST NAME</Text>
                    <TextInput
                      value={customerName}
                      onChangeText={setCustomerName}
                      placeholder="Optional"
                      placeholderTextColor="#94a3b8"
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
                    />
                  </View>
                </View>

                <View>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>CUSTOMER WHATSAPP NUMBER</Text>
                  <TextInput
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    keyboardType="phone-pad"
                    placeholder="10-digit WhatsApp number (optional)"
                    placeholderTextColor="#94a3b8"
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
                  />
                </View>

                <TouchableOpacity
                  onPress={handleSettle}
                  disabled={submitting}
                  style={[styles.primaryBtn, { backgroundColor: '#16a34a', opacity: submitting ? 0.6 : 1 }]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {baseGross > 0 ? `Collect ${fmt(finalPayable)} & Close Table` : `Mark Paid (${method}) & Close Table`}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : (
            <View style={{ alignItems: 'center', gap: 12, paddingTop: 6 }}>
              <View style={styles.successCircle}>
                <Feather name="check-circle" size={32} color="#16a34a" />
              </View>
              <Text style={[styles.settledAmount, { color: colors.text }]}>{fmt(settledBill.total)}</Text>
              <Text style={[styles.settledMeta, { color: colors.textMuted }]}>
                {displayTableLabel} is now free • {settledBill.invoiceNumber}
              </Text>

              <TouchableOpacity
                onPress={() => openWhatsappBill(settledBill)}
                style={[styles.primaryBtn, { backgroundColor: '#16a34a', width: '100%' }]}
              >
                <Feather name="message-circle" size={16} color="#fff" />
                <Text style={styles.primaryBtnText}>Send Bill on WhatsApp</Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
                <TouchableOpacity
                  onPress={() => openBillSlipBrowser(settledBill.invoiceNumber)}
                  style={[styles.secondaryBtn, { flex: 1, backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Feather name="external-link" size={14} color={colors.text} />
                  <Text style={[styles.secondaryBtnText, { color: colors.text }]}>View / PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => shareBillLink(settledBill)}
                  style={[styles.secondaryBtn, { flex: 1, backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Feather name="share-2" size={14} color={colors.text} />
                  <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Share Link</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={onClose}
                style={[styles.doneBtn, { borderColor: colors.border }]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.textMuted }]}>Done</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottomWidth: 1 },
  title: { fontSize: 17, fontWeight: '900' },
  sub: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  closeBtn: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  breakdownBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 5 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  labelTxt: { fontSize: 12, fontWeight: '600' },
  valTxt: { fontSize: 12, fontWeight: '700' },
  divider: { height: 1, marginVertical: 2 },
  totalLabel: { fontSize: 14, fontWeight: '900' },
  totalVal: { fontSize: 16, fontWeight: '900' },
  fieldLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, marginBottom: 5 },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  methodText: { fontSize: 12, fontWeight: '800' },
  qrBox: { alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  qrInner: { backgroundColor: '#fff', padding: 8, borderRadius: 10, borderWidth: 1, borderColor: '#bbf7d0' },
  qrTitle: { fontSize: 14, fontWeight: '900', color: '#065f46' },
  qrSub: { fontSize: 11, fontWeight: '600', color: '#047857', textAlign: 'center' },
  qrTipBox: { borderWidth: 1, borderRadius: 10, padding: 10 },
  qrTipTxt: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, fontWeight: '600' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 13, borderRadius: 12, marginTop: 4 },
  primaryBtnText: { color: '#fff', fontSize: 14, fontWeight: '900' },
  successCircle: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center' },
  settledAmount: { fontSize: 22, fontWeight: '900' },
  settledMeta: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  secondaryBtnText: { fontSize: 12, fontWeight: '800' },
  doneBtn: { width: '100%', paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
});
