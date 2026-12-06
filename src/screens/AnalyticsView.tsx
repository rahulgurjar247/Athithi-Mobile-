import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, TextInput
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api } from '../api';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';

interface AnalyticsData {
  orders: number;
  topItems: { name: string; qty: number }[];
  dailyBreakdown: { date: string; orders: number }[];
  startDate: string;
  endDate: string;
}

function fmtDate(d: string) {
  const dt = new Date(d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const PRESETS = [
  { label: 'Today',      days: 0 },
  { label: '7 Days',     days: 7 },
  { label: '30 Days',    days: 30 },
  { label: 'This Month', days: -1 },
];

function getPresetRange(days: number): { start: string; end: string } {
  const end = new Date();
  let start: Date;
  if (days === 0) {
    start = new Date();
  } else if (days === -1) {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
  } else {
    start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  }
  return {
    start: start.toISOString().split('T')[0],
    end:   end.toISOString().split('T')[0],
  };
}

export default function AnalyticsView() {
  const { colors } = useAppTheme();
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate]     = useState(today);
  const [data, setData]           = useState<AnalyticsData | null>(null);
  const [loading, setLoading]     = useState(false);
  const [activePreset, setActivePreset] = useState('7 Days');

  const fetchAnalytics = useCallback(async (s = startDate, e = endDate) => {
    setLoading(true);
    try {
      const { data: res } = await api.get('/admin/analytics', {
        params: { startDate: s, endDate: e }
      });
      setData(res);
    } catch {
      showToast('Failed to load analytics', 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  React.useEffect(() => { fetchAnalytics(); }, []);

  const applyPreset = (preset: typeof PRESETS[0]) => {
    const { start, end } = getPresetRange(preset.days);
    setStartDate(start);
    setEndDate(end);
    setActivePreset(preset.label);
    fetchAnalytics(start, end);
  };

  const maxOrders = data?.dailyBreakdown?.length
    ? Math.max(...data.dailyBreakdown.map(d => d.orders), 1)
    : 1;
  const activeDays = data?.dailyBreakdown?.filter(d => d.orders > 0).length || 0;
  const avgPerDay = data?.dailyBreakdown?.length
    ? Math.round((data.orders / data.dailyBreakdown.length) * 10) / 10
    : 0;

  return (
    <ScrollView style={[styles.scroll, { backgroundColor: colors.bg }]} contentContainerStyle={{ paddingBottom: 32 }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.pageTitle, { color: colors.text }]}>Order Reports</Text>
          <Text style={[styles.pageSub, { color: colors.textMuted }]}>Orders summary by date range</Text>
        </View>
        <TouchableOpacity style={[styles.fetchBtn, { backgroundColor: colors.primarySoft }]} onPress={() => fetchAnalytics()} disabled={loading}>
          {loading
            ? <ActivityIndicator size="small" color={colors.primary} />
            : <><Feather name="refresh-cw" size={13} color={colors.primary} /><Text style={[styles.fetchBtnText, { color: colors.primaryText }]}>Refresh</Text></>
          }
        </TouchableOpacity>
      </View>

      {/* Quick Presets */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetRow} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        {PRESETS.map(p => (
          <TouchableOpacity
            key={p.label}
            style={[styles.presetBtn, { backgroundColor: colors.surface, borderColor: colors.border }, activePreset === p.label && { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={() => applyPreset(p)}
          >
            <Text style={[styles.presetLabel, { color: colors.textMuted }, activePreset === p.label && styles.presetLabelActive]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Custom Date Range */}
      <View style={styles.dateRow}>
        <View style={styles.dateInput}>
          <Text style={[styles.dateLabel, { color: colors.textMuted }]}>From</Text>
          <TextInput
            style={[styles.dateField, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
            value={startDate}
            onChangeText={v => { setStartDate(v); setActivePreset(''); }}
            placeholder="YYYY-MM-DD"
            keyboardType="numeric"
          />
        </View>
        <Feather name="arrow-right" size={16} color={colors.textMuted} style={{ marginTop: 20 }} />
        <View style={styles.dateInput}>
          <Text style={[styles.dateLabel, { color: colors.textMuted }]}>To</Text>
          <TextInput
            style={[styles.dateField, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
            value={endDate}
            onChangeText={v => { setEndDate(v); setActivePreset(''); }}
            placeholder="YYYY-MM-DD"
            keyboardType="numeric"
          />
        </View>
        <TouchableOpacity style={[styles.goBtn, { backgroundColor: colors.primary }]} onPress={() => fetchAnalytics()} disabled={loading}>
          <Text style={styles.goBtnText}>Go</Text>
        </TouchableOpacity>
      </View>

      {loading && (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#0ea5e9" />
          <Text style={{ color: '#94a3b8', marginTop: 10 }}>Loading order report...</Text>
        </View>
      )}

      {!loading && data && (
        <>
          {/* KPI Cards */}
          <View style={styles.kpiGrid}>
            <View style={[styles.kpiCard, { backgroundColor: '#eff6ff' }]}>
              <Text style={styles.kpiLabel}>TOTAL ORDERS</Text>
              <Text style={[styles.kpiValue, { color: '#2563eb' }]}>{data.orders}</Text>
              <Text style={styles.kpiSub}>{fmtDate(data.startDate)} – {fmtDate(data.endDate)}</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: '#f0fdf4' }]}>
              <Text style={styles.kpiLabel}>AVG / DAY</Text>
              <Text style={[styles.kpiValue, { color: '#16a34a' }]}>{avgPerDay}</Text>
              <Text style={styles.kpiSub}>Orders per day</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: '#fff7ed' }]}>
              <Text style={styles.kpiLabel}>ACTIVE DAYS</Text>
              <Text style={[styles.kpiValue, { color: '#ea580c' }]}>{activeDays}</Text>
              <Text style={styles.kpiSub}>Days with orders</Text>
            </View>
          </View>

          {/* Daily Orders Bar Chart */}
          {data.dailyBreakdown.length > 0 && (
            <View style={[styles.section, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Daily Orders</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
                {data.dailyBreakdown.map(day => (
                  <View key={day.date} style={styles.barWrap}>
                    <Text style={[styles.barAmount, { color: colors.primary }]}>
                      {day.orders > 0 ? `${day.orders}` : '—'}
                    </Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          { backgroundColor: colors.primary, height: Math.max((day.orders / maxOrders) * 80, day.orders > 0 ? 6 : 0) }
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDate, { color: colors.textMuted }]}>{fmtDate(day.date).replace(' ', '\n')}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Top 5 Dishes */}
          {data.topItems.length > 0 && (
            <View style={[styles.section, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>🍽 Most Ordered Dishes</Text>
              {data.topItems.map((item, i) => (
                <View key={i} style={[styles.topItemRow, { borderBottomColor: colors.border }]}>
                  <View style={[styles.rankBadge, { backgroundColor: colors.surfaceAlt }]}>
                    <Text style={[styles.rankText, { color: colors.text }]}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.itemQty, { color: colors.textMuted }]}>Top ordered item</Text>
                  </View>
                  <Text style={[styles.itemCount, { color: colors.primary }]}>{item.qty} qty</Text>
                </View>
              ))}
            </View>
          )}

          {data.orders === 0 && (
            <View style={styles.noDataWrap}>
              <Feather name="bar-chart-2" size={40} color="#d1d5db" />
              <Text style={styles.noDataText}>No orders in this range</Text>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f8fafc' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, paddingBottom: 8 },
  pageTitle: { fontSize: 22, fontWeight: '900', color: '#0f172a' },
  pageSub: { fontSize: 13, color: '#94a3b8', marginTop: 2 },
  fetchBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#eff6ff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  fetchBtnText: { color: '#0ea5e9', fontWeight: '700', fontSize: 13 },
  presetRow: { marginBottom: 12 },
  presetBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  presetBtnActive: { backgroundColor: '#0ea5e9', borderColor: '#0ea5e9' },
  presetLabel: { fontSize: 13, fontWeight: '700', color: '#64748b' },
  presetLabelActive: { color: '#fff' },
  dateRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, gap: 10, marginBottom: 16 },
  dateInput: { flex: 1 },
  dateLabel: { fontSize: 11, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4 },
  dateField: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, fontWeight: '600', color: '#0f172a' },
  goBtn: { backgroundColor: '#0f172a', paddingHorizontal: 18, paddingVertical: 11, borderRadius: 10 },
  goBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  loadingBox: { alignItems: 'center', paddingTop: 60 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, gap: 10, marginBottom: 8 },
  kpiCard: { flex: 1, minWidth: '30%', borderRadius: 16, padding: 14, gap: 4 },
  kpiLabel: { fontSize: 10, fontWeight: '800', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 },
  kpiValue: { fontSize: 22, fontWeight: '900' },
  kpiSub: { fontSize: 11, color: '#94a3b8' },
  section: { marginHorizontal: 16, marginTop: 16, backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a', marginBottom: 16 },
  barWrap: { alignItems: 'center', width: 44 },
  barAmount: { fontSize: 10, color: '#0284c7', fontWeight: '800', marginBottom: 4, textAlign: 'center' },
  barTrack: { height: 80, justifyContent: 'flex-end', width: 24 },
  bar: { width: 24, backgroundColor: '#0ea5e9', borderRadius: 4 },
  barDate: { fontSize: 9, color: '#94a3b8', textAlign: 'center', marginTop: 6, lineHeight: 12 },
  topItemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  rankBadge: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 13, fontWeight: '900', color: '#374151' },
  itemName: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  itemQty: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  itemCount: { fontSize: 14, fontWeight: '800', color: '#0284c7' },
  noDataWrap: { alignItems: 'center', paddingTop: 60, gap: 12 },
  noDataText: { fontSize: 16, fontWeight: '600', color: '#9ca3af' },
});
