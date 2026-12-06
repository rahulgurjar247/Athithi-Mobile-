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
  const [method, setMethod] = useState<'UPI' | 'CASH' | 'ONLINE'>('UPI');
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

  const baseGross = subtotal + cgst + sgst > 0 ? subtotal + cgst + sgst : total;
  const discountVal = Math.max(0, Math.min(Number(discount) || 0, baseGross));
  const finalPayable = Math.max(0, baseGross - discountVal);
  const upiPayUri =
    upiId && finalPayable > 0
      ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(hotelName)}&am=${finalPayable.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Table ${tableNumber}`)}`
      : '';

  const handleSettle = async () => {
    if (!sessionId) return;
    setSubmitting(true);
    try {
      const endpoint =
        mode === 'waiter' ? `/waiter/sessions/${sessionId}/settle` : `/admin/sessions/${sessionId}/settle`;
      const { data } = await api.post(endpoint, {
        method,
        discount: discountVal,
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
                {settledBill ? 'Bill Settled' : `Close Table ${tableNumber}`}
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
                    <View style={styles.rowBetween}>
                      <Text style={[styles.labelTxt, { color: colors.textMuted }]}>CGST + SGST</Text>
                      <Text style={[styles.valTxt, { color: colors.text }]}>{fmt(cgst + sgst)}</Text>
                    </View>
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
                    {(['UPI', 'CASH', 'ONLINE'] as const).map((m) => {
                      const active = method === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          onPress={() => setMethod(m)}
                          style={[
                            styles.methodBtn,
                            {
                              backgroundColor: active ? colors.primary : colors.surfaceAlt,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text style={[styles.methodText, { color: active ? '#fff' : colors.text }]}>{m}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {method === 'UPI' && (
                  upiPayUri ? (
                    <View style={[styles.qrBox, { backgroundColor: '#ecfdf5', borderColor: '#86efac' }]}>
                      <View style={styles.qrInner}>
                        <QRCode value={upiPayUri} size={130} backgroundColor="#ffffff" color="#0f172a" />
                      </View>
                      <Text style={styles.qrTitle}>Scan & Pay {fmt(finalPayable)}</Text>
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
                Table {tableNumber} is now free • {settledBill.invoiceNumber}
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
