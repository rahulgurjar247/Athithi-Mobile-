import React, { useEffect, useState, useCallback, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView, 
  RefreshControl, 
  ActivityIndicator, 
  Alert,
  AppState,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import ManualOrderModal from '../components/ManualOrderModal';
import { useAppTheme } from '../theme';

interface AdminDashboardProps {
  onNavigateTab?: (tab: string) => void;
}

export default function AdminDashboard({ onNavigateTab }: AdminDashboardProps) {
  const { colors } = useAppTheme();
  const [stats, setStats] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateFilter, setDateFilter] = useState<'today' | 'yesterday' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [manualOrderTarget, setManualOrderTarget] = useState<{
    tableNumber?: string;
    sessionId?: string | null;
  } | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, ordersRes] = await Promise.all([
        api.get('/admin/dashboard'),
        api.get('/admin/orders', {
          params: { date: dateFilter, status: statusFilter }
        })
      ]);
      setStats(statsRes.data);
      setOrders(ordersRes.data || []);
    } catch (err: any) {
      console.error('Failed to load mobile dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dateFilter, statusFilter]);

  const fetchDataRef = useRef<() => void>(() => {});
  fetchDataRef.current = fetchData;

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const socket = io(API_ORIGIN, {
      transports: ['websocket', 'polling'],
      auth: { token: getAuthToken() },
      reconnectionAttempts: 5,
    });
    socket.on('connect', () => {
      const hid = getActiveHotelId();
      if (hid) socket.emit('join:hotel', hid);
    });
    const refreshNow = () => fetchDataRef.current();
    socket.on('kitchen:newOrder', refreshNow);
    socket.on('kitchen:orderUpdated', refreshNow);
    socket.on('order:statusUpdated', refreshNow);
    socket.on('waiter:billSettled', refreshNow);

    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshNow();
    });
    // Fallback poll only when Socket.IO is disconnected and app is active
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && !socket.connected) {
        refreshNow();
      }
    }, 30000);

    return () => {
      socket.disconnect();
      appSub.remove();
      clearInterval(interval);
    };
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleUpdateStatus = async (orderId: string, nextStatus: string) => {
    try {
      await api.patch(`/admin/orders/${orderId}/status`, { status: nextStatus });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update order status');
    }
  };

  const handleCancelOrder = (orderId: string) => {
    Alert.alert(
      'Cancel Order',
      'Are you sure you want to cancel this order?',
      [
        { text: 'No', style: 'cancel' },
        { 
          text: 'Yes, Cancel', 
          style: 'destructive',
          onPress: () => handleUpdateStatus(orderId, 'CANCELLED')
        }
      ]
    );
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PLACED': return { bg: '#fef3c7', text: '#b45309', label: 'New Placed' };
      case 'ACCEPTED': return { bg: '#e0f2fe', text: '#0369a1', label: 'Accepted' };
      case 'PREPARING': return { bg: '#ffedd5', text: '#c2410c', label: 'In Kitchen' };
      case 'READY': return { bg: '#f3e8ff', text: '#7e22ce', label: 'Ready' };
      case 'SERVED': return { bg: '#dcfce7', text: '#15803d', label: 'Served' };
      case 'CANCELLED': return { bg: '#fee2e2', text: '#b91c1c', label: 'Cancelled' };
      default: return { bg: '#f3f4f6', text: '#4b5563', label: status };
    }
  };

  if (loading && !stats) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#0ea5e9" />
        <Text style={styles.loadingText}>Loading live operations...</Text>
      </View>
    );
  }

  const kitchenQueue = ((stats?.statusBreakdown?.PLACED || 0) + (stats?.statusBreakdown?.ACCEPTED || 0) + (stats?.statusBreakdown?.PREPARING || 0));

  return (
    <>
    <ManualOrderModal
      visible={manualOrderTarget !== null}
      defaultTableNumber={manualOrderTarget?.tableNumber}
      defaultSessionId={manualOrderTarget?.sessionId || null}
      onClose={() => setManualOrderTarget(null)}
      onOrderCreated={fetchData}
      mode="admin"
    />
    <ScrollView 
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
      }
    >
      {/* Compact Top Header */}
      <View style={styles.topHeaderRow}>
        <View>
          <Text style={[styles.pageTitle, { color: colors.text }]}>Dashboard</Text>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>Live kitchen & table orders</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            style={[styles.syncBtn, { backgroundColor: colors.primary }]}
            onPress={() => setManualOrderTarget({ tableNumber: '', sessionId: null })}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={14} color="#fff" />
            <Text style={[styles.syncBtnText, { color: '#fff' }]}>Order</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.syncBtn, { backgroundColor: colors.primarySoft }]} 
            onPress={onRefresh}
            activeOpacity={0.7}
          >
            <Feather name="refresh-cw" size={14} color={colors.primary} />
            <Text style={[styles.syncBtnText, { color: colors.primaryText }]}>Sync</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* KPI Cards Grid */}
      <View style={styles.grid}>
        {/* Metric 1: Today's Orders */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardLabel, { color: colors.textMuted }]}>TODAY'S ORDERS</Text>
            <View style={[styles.cardIconBox, { backgroundColor: '#eff6ff' }]}>
              <Feather name="shopping-bag" size={16} color="#2563eb" />
            </View>
          </View>
          <Text style={[styles.cardValue, { color: colors.text }]}>{stats?.todayOrders || 0}</Text>
          <Text style={[styles.cardSubText, { color: colors.textMuted }]}>
            {stats?.statusBreakdown?.CANCELLED || 0} cancelled
          </Text>
        </View>

        {/* Metric 2: Served Today */}
        <View style={[styles.card, styles.cardAccentRevenue, { backgroundColor: colors.surface }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardLabel, { color: colors.textMuted }]}>SERVED TODAY</Text>
            <View style={[styles.cardIconBox, { backgroundColor: '#ecfdf5' }]}>
              <Feather name="check-circle" size={16} color="#059669" />
            </View>
          </View>
          <Text style={[styles.cardValue, { color: colors.text }]}>
            {stats?.statusBreakdown?.SERVED || 0}
          </Text>
          <Text style={[styles.cardSubText, { color: colors.textMuted }]}>Completed orders</Text>
        </View>

        {/* Metric 3: Active Tables */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardLabel, { color: colors.textMuted }]}>ACTIVE TABLES</Text>
            <View style={[styles.cardIconBox, { backgroundColor: '#fffbeb' }]}>
              <Feather name="users" size={16} color="#d97706" />
            </View>
          </View>
          <Text style={[styles.cardValue, { color: colors.text }]}>
            {stats?.activeTables || 0} / {stats?.totalTables || 0}
          </Text>
          <Text style={[styles.cardSubText, { color: colors.textMuted }]}>Currently dining</Text>
        </View>

        {/* Metric 4: Kitchen Queue */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardLabel, { color: colors.textMuted }]}>KITCHEN QUEUE</Text>
            <View style={[styles.cardIconBox, { backgroundColor: '#fff1f2' }]}>
              <Feather name="zap" size={16} color="#e11d48" />
            </View>
          </View>
          <Text style={[styles.cardValue, { color: colors.text }]}>{kitchenQueue}</Text>
          <Text style={[styles.cardSubText, { color: colors.textMuted }]}>
            {stats?.statusBreakdown?.PLACED || 0} new • {stats?.statusBreakdown?.PREPARING || 0} cooking
          </Text>
        </View>
      </View>

      {/* Day's Orders Section */}
      <View style={[styles.ordersSection, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>All Orders Tracker</Text>
            <Text style={styles.sectionSub}>Live feed of all customer orders</Text>
          </View>

          {/* Date Selector Segment */}
          <View style={styles.dateSegment}>
            {(['today', 'yesterday', 'all'] as const).map(d => (
              <TouchableOpacity
                key={d}
                onPress={() => setDateFilter(d)}
                style={[styles.dateSegmentBtn, dateFilter === d && styles.dateSegmentBtnActive]}
                activeOpacity={0.7}
              >
                <Text style={[styles.dateSegmentText, dateFilter === d && styles.dateSegmentTextActive]}>
                  {d === 'today' ? 'Today' : d === 'yesterday' ? 'Yday' : 'All'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Status Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.statusChipsScroll}>
          {[
            { key: 'ALL', label: 'All Orders' },
            { key: 'PLACED', label: 'New' },
            { key: 'PREPARING', label: 'Cooking' },
            { key: 'READY', label: 'Ready' },
            { key: 'SERVED', label: 'Served' },
            { key: 'CANCELLED', label: 'Cancelled' }
          ].map(chip => (
            <TouchableOpacity
              key={chip.key}
              onPress={() => setStatusFilter(chip.key)}
              style={[
                styles.statusChip,
                statusFilter === chip.key && styles.statusChipActive
              ]}
              activeOpacity={0.7}
            >
              <Text style={[
                styles.statusChipText,
                statusFilter === chip.key && styles.statusChipTextActive
              ]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Orders List */}
        {orders.length === 0 ? (
          <View style={styles.emptyOrdersBox}>
            <Feather name="inbox" size={36} color="#d1d5db" />
            <Text style={styles.emptyOrdersTitle}>No orders found</Text>
            <Text style={styles.emptyOrdersSubtitle}>
              Orders placed from scanned QR codes will show up here in real-time.
            </Text>
          </View>
        ) : (
          orders.map((order: any) => {
            const timeStr = new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const statusConfig = getStatusColor(order.status);

            return (
              <View key={order._id} style={styles.orderCard}>
                {/* Top Row: Table and Status */}
                <View style={styles.orderCardHeader}>
                  <View style={styles.tableBadge}>
                    <Text style={styles.tableBadgeText}>
                      🍽️ {order.tableName || `Table ${order.tableNumber}`}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusConfig.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: statusConfig.text }]}>
                      {statusConfig.label}
                    </Text>
                  </View>
                </View>

                {/* Sub row: ID and Time */}
                <View style={styles.orderMetaRow}>
                  <Text style={styles.orderIdText}>#{order._id.slice(-6).toUpperCase()}</Text>
                  <Text style={styles.orderTimeText}>{timeStr}</Text>
                </View>

                {/* Items Box */}
                <View style={styles.orderItemsBox}>
                  {(order.items || []).map((item: any, idx: number) => (
                    <View key={idx} style={{ paddingVertical: 2 }}>
                      <View style={styles.itemRow}>
                        <Text style={styles.itemQty}>{item.qty}x</Text>
                        <Text style={[styles.itemName, { flex: 1 }]} numberOfLines={1}>{item.nameSnapshot}</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#64748b' }}>
                          ₹{((item.priceSnapshot || 0) * (item.qty || 1)).toFixed(0)}
                        </Text>
                      </View>
                      {item.note ? (
                        <Text style={{ fontSize: 11, color: '#b45309', fontStyle: 'italic', marginLeft: 28 }}>
                          Note: {item.note}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                  {order.note ? (
                    <Text style={styles.orderNoteText}>Note: "{order.note}"</Text>
                  ) : null}
                  {(() => {
                    const sub = Number(order.subtotal || (order.items || []).reduce((acc: number, it: any) => acc + (it.priceSnapshot || 0) * (it.qty || 1), 0));
                    const cgst = Number(order.cgst || 0);
                    const sgst = Number(order.sgst || 0);
                    const tax = Number(order.tax ?? (cgst + sgst));
                    const tot = Number(order.total || (sub + tax));
                    return (
                      <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#e2e8f0', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, color: '#64748b', fontWeight: '600' }}>
                          Sub ₹{sub.toFixed(2)}{tax > 0 ? ` • CGST ₹${cgst.toFixed(2)} • SGST ₹${sgst.toFixed(2)}` : ''}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#0f172a' }}>
                          ₹{tot.toFixed(2)}
                        </Text>
                      </View>
                    );
                  })()}
                </View>

                {/* Items Count and Actions */}
                <View style={styles.orderFooter}>
                  <View>
                    <Text style={styles.billLabel}>ITEMS</Text>
                    <Text style={styles.billTotal}>
                      {(order.items || []).reduce((sum: number, item: any) => sum + (item.qty || 1), 0)} qty
                    </Text>
                  </View>

                  <View style={styles.actionButtonsRow}>
                    {order.sessionId && order.sessionStatus !== 'CLOSED' && order.status !== 'CANCELLED' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primary }]}
                        onPress={() =>
                          setManualOrderTarget({
                            tableNumber: order.isCounter ? 'Counter' : order.tableNumber,
                            sessionId: order.sessionId || null,
                          })
                        }
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.actionBtnText, { color: colors.primaryText }]}>+ Add</Text>
                      </TouchableOpacity>
                    )}

                    {order.status === 'PLACED' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#2563eb' }]}
                        onPress={() => handleUpdateStatus(order._id, 'ACCEPTED')}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.actionBtnText}>Accept</Text>
                      </TouchableOpacity>
                    )}

                    {order.status === 'ACCEPTED' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#ea580c' }]}
                        onPress={() => handleUpdateStatus(order._id, 'PREPARING')}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.actionBtnText}>Start Prep</Text>
                      </TouchableOpacity>
                    )}

                    {order.status === 'PREPARING' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#7e22ce' }]}
                        onPress={() => handleUpdateStatus(order._id, 'READY')}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.actionBtnText}>Mark Ready</Text>
                      </TouchableOpacity>
                    )}

                    {order.status === 'READY' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#15803d' }]}
                        onPress={() => handleUpdateStatus(order._id, 'SERVED')}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.actionBtnText}>Mark Served</Text>
                      </TouchableOpacity>
                    )}

                    {['PLACED', 'ACCEPTED'].includes(order.status) && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#fee2e2' }]}
                        onPress={() => handleCancelOrder(order._id)}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.actionBtnText, { color: '#b91c1c' }]}>Cancel</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9fafb' },
  contentContainer: { padding: 16, paddingBottom: 40 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f9fafb' },
  loadingText: { marginTop: 12, fontSize: 14, color: '#6b7280', fontWeight: '500' },
  
  // Top Header Row
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0f172a',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  syncBtnText: {
    color: '#0369a1',
    fontSize: 12,
    fontWeight: '700',
  },

  // KPI Grid
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16 },
  card: { backgroundColor: '#ffffff', padding: 14, borderRadius: 16, width: '48%', marginBottom: 12, borderWidth: 1, borderColor: '#f1f5f9' },
  cardAccentRevenue: { borderColor: '#d1fae5' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardLabel: { fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 0.3 },
  cardIconBox: { width: 28, height: 28, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  cardValue: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  cardSubText: { fontSize: 10, color: '#94a3b8', marginTop: 2, fontWeight: '500' },

  // Orders Section
  ordersSection: { backgroundColor: '#ffffff', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#f1f5f9' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  sectionSub: { fontSize: 11, color: '#64748b', marginTop: 1 },
  
  // Date Segment
  dateSegment: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 10, padding: 2 },
  dateSegmentBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  dateSegmentBtnActive: { backgroundColor: '#ffffff' },
  dateSegmentText: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  dateSegmentTextActive: { color: '#0f172a' },

  // Status Chips
  statusChipsScroll: { marginBottom: 14 },
  statusChip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 12, backgroundColor: '#f1f5f9', marginRight: 8 },
  statusChipActive: { backgroundColor: '#0f172a' },
  statusChipText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  statusChipTextActive: { color: '#ffffff' },

  // Empty Box
  emptyOrdersBox: { paddingVertical: 36, alignItems: 'center', justifyContent: 'center' },
  emptyOrdersTitle: { fontSize: 15, fontWeight: '700', color: '#374151', marginTop: 10 },
  emptyOrdersSubtitle: { fontSize: 12, color: '#9ca3af', textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },

  // Order Card
  orderCard: { backgroundColor: '#f8fafc', borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  orderCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tableBadge: { backgroundColor: '#e0f2fe', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#bae6fd' },
  tableBadgeText: { fontSize: 13, fontWeight: '800', color: '#0369a1' },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  orderMetaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 },
  orderIdText: { fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' },
  orderTimeText: { fontSize: 11, color: '#64748b', fontWeight: '500' },
  
  // Items in Order
  orderItemsBox: { backgroundColor: '#ffffff', borderRadius: 12, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#f1f5f9' },
  itemRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 3 },
  itemQty: { fontSize: 13, fontWeight: '800', color: '#0ea5e9', width: 28 },
  itemName: { flex: 1, fontSize: 13, color: '#1e293b', fontWeight: '600' },
  itemPrice: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  orderNoteText: { fontSize: 11, color: '#b45309', fontStyle: 'italic', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: '#f1f5f9' },

  // Footer & Actions
  orderFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 },
  billLabel: { fontSize: 9, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.5 },
  billTotal: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  actionButtonsRow: { flexDirection: 'row', gap: 6 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  actionBtnText: { color: '#ffffff', fontSize: 11, fontWeight: '800' }
});
