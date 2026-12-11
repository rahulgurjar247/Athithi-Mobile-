import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api } from '../api';
import { useAppTheme } from '../theme';
import { showToast } from '../utils/toast';
import {
  MobileBillData,
  openBillSlipBrowser,
  openWhatsappBill,
  shareBillLink,
} from '../utils/whatsappBill';

const fmt = (n?: number) => `₹${Number(n || 0).toFixed(2)}`;

export default function BillsView({ mode = 'admin' }: { mode?: 'admin' | 'waiter' }) {
  const { colors } = useAppTheme();
  const [dateTab, setDateTab] = useState<'today' | 'yesterday' | 'all'>('today');
  const [search, setSearch] = useState('');
  const [bills, setBills] = useState<MobileBillData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchBills = useCallback(async () => {
    try {
      const endpoint = mode === 'waiter' ? '/waiter/bills' : '/admin/bills';
      const { data } = await api.get(endpoint, {
        params: { date: dateTab, search: search.trim() || undefined },
      });
      setBills(data || []);
    } catch {
      showToast('Failed to load bills', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dateTab, search, mode]);

  useEffect(() => {
    setLoading(true);
    fetchBills();
  }, [fetchBills]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.topBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.dateGroup, { backgroundColor: colors.surfaceAlt }]}>
          {(['today', 'yesterday', 'all'] as const).map((tab) => {
            const active = dateTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setDateTab(tab)}
                style={[styles.dateBtn, active && { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
              >
                <Text style={[styles.dateText, { color: active ? colors.text : colors.textMuted }]}>
                  {tab === 'today' ? 'Today' : tab === 'yesterday' ? 'Yest' : 'All'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.searchBox, { backgroundColor: colors.surfaceAlt }]}>
          <Feather name="search" size={14} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search invoice, table, phone..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Feather name="x" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 28 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchBills();
              }}
              colors={[colors.primary]}
            />
          }
        >
          {bills.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Feather name="file-text" size={40} color="#cbd5e1" />
              <Text style={[styles.emptyTitle, { color: colors.textMuted }]}>No settled bills found</Text>
              <Text style={styles.emptySub}>Close an occupied table to generate a digital bill slip.</Text>
            </View>
          ) : (
            bills.map((bill) => {
              const dt = new Date(bill.paidAt || bill.createdAt || Date.now());
              return (
                <View
                  key={bill._id || bill.invoiceNumber}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={styles.cardTop}>
                    <View>
                      <Text style={[styles.invText, { color: colors.text }]}>{bill.invoiceNumber}</Text>
                      <Text style={[styles.metaTxt, { color: colors.textMuted }]}>
                        {bill.tableNumber
                          ? /^counter/i.test(String(bill.tableNumber))
                            ? bill.tableNumber
                            : `Table ${bill.tableNumber}`
                          : 'Direct'} • {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {(bill.customerName || bill.customerPhone)
                          ? ` • ${[bill.customerName, bill.customerPhone].filter(Boolean).join(' • ')}`
                          : ''}
                      </Text>
                    </View>
                    <View style={styles.paidPill}>
                      <Text style={styles.paidText}>
                        {bill.method === 'SPLIT' && bill.paymentBreakdown
                          ? `SPLIT (₹${Number(bill.paymentBreakdown.cash || 0).toFixed(0)}+₹${Number(bill.paymentBreakdown.upi || 0).toFixed(0)})`
                          : bill.method || 'PAID'}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.summaryStrip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                    <Text style={[styles.breakText, { color: colors.textMuted }]}>
                      Sub {fmt(bill.subtotal)}
                      {((bill.cgst || 0) + (bill.sgst || 0)) > 0
                        ? ` • CGST ${fmt(bill.cgst)} • SGST ${fmt(bill.sgst)}`
                        : ''}
                      {(bill.discount || 0) > 0 ? ` • Disc -${fmt(bill.discount)}` : ''}
                    </Text>
                    <Text style={[styles.totalText, { color: colors.text }]}>{fmt(bill.total)}</Text>
                  </View>

                  <View style={styles.actions}>
                    <TouchableOpacity
                      onPress={() => openWhatsappBill(bill)}
                      style={[styles.waBtn]}
                    >
                      <Feather name="message-circle" size={14} color="#fff" />
                      <Text style={styles.waBtnText}>WhatsApp</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => openBillSlipBrowser(bill.invoiceNumber)}
                      style={[styles.secBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                    >
                      <Feather name="external-link" size={13} color={colors.text} />
                      <Text style={[styles.secBtnText, { color: colors.text }]}>Slip</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => shareBillLink(bill)}
                      style={[styles.secBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                    >
                      <Feather name="share-2" size={13} color={colors.text} />
                      <Text style={[styles.secBtnText, { color: colors.text }]}>Share</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { padding: 12, borderBottomWidth: 1, gap: 8 },
  dateGroup: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  dateBtn: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8 },
  dateText: { fontSize: 12, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput: { flex: 1, fontSize: 13 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyWrap: { alignItems: 'center', paddingTop: 70, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
  emptySub: { fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingHorizontal: 24 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  invText: { fontSize: 14, fontWeight: '900' },
  metaTxt: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  paidPill: { backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  paidText: { fontSize: 10, fontWeight: '800', color: '#15803d' },
  summaryStrip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, gap: 8 },
  breakText: { fontSize: 11, fontWeight: '600', flex: 1 },
  totalText: { fontSize: 14, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 8 },
  waBtn: { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#16a34a', paddingVertical: 9, borderRadius: 9 },
  waBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  secBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, paddingVertical: 9, borderRadius: 9 },
  secBtnText: { fontSize: 12, fontWeight: '700' },
});
