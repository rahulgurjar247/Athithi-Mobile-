import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator, Alert, TextInput
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import { showToast } from '../utils/toast';
import ManualOrderModal from '../components/ManualOrderModal';
import { useAppTheme } from '../theme';

type OrderStatus = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';

interface OrderItem {
  nameSnapshot: string;
  priceSnapshot: number;
  qty: number;
  note?: string;
}

interface Order {
  _id: string;
  sessionId?: string;
  sessionStatus?: string | null;
  isCounter?: boolean;
  tableNumber: string;
  tableName: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal?: number;
  cgst?: number;
  sgst?: number;
  tax?: number;
  total: number;
  note?: string;
  createdAt: string;
}

const STATUS_CONFIG: Record<OrderStatus, { bg: string; text: string; accent: string; label: string }> = {
  PLACED:    { bg: '#fef3c7', text: '#b45309', accent: '#f59e0b', label: 'New' },
  ACCEPTED:  { bg: '#e0f2fe', text: '#0369a1', accent: '#0ea5e9', label: 'Accepted' },
  PREPARING: { bg: '#ffedd5', text: '#c2410c', accent: '#f97316', label: 'Cooking' },
  READY:     { bg: '#f3e8ff', text: '#7e22ce', accent: '#8b5cf6', label: 'Ready' },
  SERVED:    { bg: '#dcfce7', text: '#15803d', accent: '#10b981', label: 'Served' },
  CANCELLED: { bg: '#fee2e2', text: '#b91c1c', accent: '#ef4444', label: 'Cancelled' },
};

const NEXT_STATUS: Partial<Record<OrderStatus, { label: string; next: OrderStatus; color: string }>> = {
  PLACED:    { label: 'Accept',      next: 'ACCEPTED',  color: '#2563eb' },
  ACCEPTED:  { label: 'Start Prep',  next: 'PREPARING', color: '#ea580c' },
  PREPARING: { label: 'Mark Ready',  next: 'READY',     color: '#7e22ce' },
  READY:     { label: 'Mark Served', next: 'SERVED',    color: '#15803d' },
};

const DATE_TABS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yday' },
  { key: 'all', label: 'All' },
] as const;

const STATUS_CHIPS = [
  { key: 'ALL',       label: 'All' },
  { key: 'PLACED',    label: 'New' },
  { key: 'ACCEPTED',  label: 'Accepted' },
  { key: 'PREPARING', label: 'Cooking' },
  { key: 'READY',     label: 'Ready' },
  { key: 'SERVED',    label: 'Served' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

function timeAgo(dateStr: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function OrdersManager() {
  const { colors } = useAppTheme();
  const [orders, setOrders] = useState<Order[]>([]);
  const [manualOrderTarget, setManualOrderTarget] = useState<{
    tableNumber?: string;
    sessionId?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateTab, setDateTab] = useState<'today' | 'yesterday' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const fetchOrders = useCallback(async (d = dateTab, s = statusFilter, q = search) => {
    try {
      const params: any = { date: d };
      if (s !== 'ALL') params.status = s;
      if (q.trim()) params.search = q.trim();
      const { data } = await api.get('/admin/orders', { params });
      setOrders(data || []);
    } catch {
      showToast('Failed to load orders', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dateTab, statusFilter, search]);

  useEffect(() => {
    fetchOrders(dateTab, statusFilter, search);
  }, [dateTab, statusFilter]);

  useEffect(() => {
    const socket = io(API_ORIGIN, {
      transports: ['websocket', 'polling'],
      auth: { token: getAuthToken() },
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;
    socket.on('connect', () => {
      setConnected(true);
      const hotelId = getActiveHotelId();
      if (hotelId) socket.emit('join:hotel', hotelId);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('kitchen:newOrder', () => {
      if (dateTab === 'today') fetchOrders('today', statusFilter, search);
    });
    socket.on('kitchen:orderUpdated', (updated: Order) => {
      setOrders(prev => prev.map(o => o._id === updated._id ? { ...o, status: updated.status } : o));
    });
    socket.on('order:statusUpdated', (updated: Order) => {
      setOrders(prev => prev.map(o => o._id === updated._id ? { ...o, status: updated.status } : o));
    });
    socket.on('waiter:orderServed', (updated: Order) => {
      setOrders(prev => prev.map(o => o._id === updated._id ? { ...o, status: 'SERVED' } : o));
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  const updateStatus = async (orderId: string, status: OrderStatus) => {
    try {
      await api.patch(`/admin/orders/${orderId}/status`, { status });
      setOrders(prev => prev.map(o => o._id === orderId ? { ...o, status } : o));
      showToast(
        status === 'SERVED' ? '✅ Marked Served' :
        status === 'CANCELLED' ? 'Order cancelled' : `Status → ${STATUS_CONFIG[status].label}`,
        status === 'CANCELLED' ? 'error' : 'success'
      );
    } catch {
      showToast('Failed to update order', 'error');
      fetchOrders();
    }
  };

  const cancelOrder = (orderId: string) => {
    Alert.alert('Cancel Order', 'Cancel this order?', [
      { text: 'No', style: 'cancel' },
      { text: 'Yes, Cancel', style: 'destructive', onPress: () => updateStatus(orderId, 'CANCELLED') }
    ]);
  };

  const activeOrders = orders.filter(o => !['SERVED', 'CANCELLED'].includes(o.status));
  const closedOrders = orders.filter(o => ['SERVED', 'CANCELLED'].includes(o.status));

  const renderOrder = (order: Order) => {
    const sc = STATUS_CONFIG[order.status];
    const action = NEXT_STATUS[order.status];
    const canCancel = ['PLACED', 'ACCEPTED'].includes(order.status);
    const canAddItems = Boolean(order.sessionId && order.sessionStatus !== 'CLOSED' && order.status !== 'CANCELLED');
    const isClosed = ['SERVED', 'CANCELLED'].includes(order.status);
    const itemCount = order.items.reduce((sum, item) => sum + (item.qty || 1), 0);

    return (
      <View
        key={order._id}
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderLeftColor: sc.accent,
          },
          isClosed && styles.cardClosed,
        ]}
      >
        {/* Top Line: Table Name, Time & ID, Status */}
        <View style={styles.cardTop}>
          <View style={styles.tableLeft}>
            <Text style={[styles.tableTitle, { color: colors.text }]}>
              {order.tableName || `Table ${order.tableNumber}`}
            </Text>
            <Text style={[styles.metaInline, { color: colors.textMuted }]}>
              #{order._id.slice(-4).toUpperCase()} • {timeAgo(order.createdAt)}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
            <Text style={[styles.statusText, { color: sc.text }]}>{sc.label}</Text>
          </View>
        </View>

        {/* Items List */}
        <View style={[styles.itemsBox, { backgroundColor: colors.surfaceAlt }]}>
          {order.items.map((item, i) => (
            <View key={i} style={{ gap: 2 }}>
              <View style={styles.itemRow}>
                <Text style={[styles.qtyText, { color: colors.primary }]}>{item.qty}×</Text>
                <Text style={[styles.itemName, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                  {item.nameSnapshot}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
                  ₹{((item.priceSnapshot || 0) * (item.qty || 1)).toFixed(0)}
                </Text>
              </View>
              {item.note ? (
                <Text style={styles.itemNoteText}>Note: {item.note}</Text>
              ) : null}
            </View>
          ))}
          {order.note ? (
            <View style={[styles.noteRow, { borderTopColor: colors.border }]}>
              <Feather name="message-square" size={11} color="#92400e" />
              <Text style={styles.noteText}>"{order.note}"</Text>
            </View>
          ) : null}

          {(() => {
            const sub = Number(order.subtotal || (order.items || []).reduce((acc, it) => acc + (it.priceSnapshot || 0) * (it.qty || 1), 0));
            const cgst = Number(order.cgst || 0);
            const sgst = Number(order.sgst || 0);
            const tax = Number(order.tax ?? (cgst + sgst));
            const tot = Number(order.total || (sub + tax));
            return (
              <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>
                    Sub ₹{sub.toFixed(2)}{tax > 0 ? ` • CGST ₹${cgst.toFixed(2)} • SGST ₹${sgst.toFixed(2)}` : ''}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: colors.text }}>
                    ₹{tot.toFixed(2)}
                  </Text>
                </View>
              </View>
            );
          })()}
        </View>

        {/* Compact Footer */}
        <View style={styles.cardFooter}>
          <Text style={[styles.itemCountText, { color: colors.textMuted }]}>
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </Text>
          <View style={styles.actionRow}>
            {canAddItems && (
              <TouchableOpacity
                style={[styles.addItemsBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
                onPress={() =>
                  setManualOrderTarget({
                    tableNumber: order.isCounter ? 'Counter' : order.tableNumber,
                    sessionId: order.sessionId || null,
                  })
                }
              >
                <Text style={[styles.addItemsBtnText, { color: colors.primaryText }]}>+ Add</Text>
              </TouchableOpacity>
            )}
            {canCancel && (
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => cancelOrder(order._id)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            )}
            {action && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: action.color }]}
                onPress={() => updateStatus(order._id, action.next)}
              >
                <Text style={styles.actionBtnText}>{action.label}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ManualOrderModal
        visible={manualOrderTarget !== null}
        defaultTableNumber={manualOrderTarget?.tableNumber}
        defaultSessionId={manualOrderTarget?.sessionId || null}
        onClose={() => setManualOrderTarget(null)}
        onOrderCreated={() => fetchOrders(dateTab, statusFilter, search)}
        mode="admin"
      />

      {/* Clean Single Top Bar */}
      <View style={[styles.topHeader, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Text style={[styles.screenTitle, { color: colors.text }]}>Orders</Text>
            <View style={[styles.livePill, { backgroundColor: connected ? '#dcfce7' : '#fee2e2' }]}>
              <View style={[styles.liveDot, { backgroundColor: connected ? '#16a34a' : '#ef4444' }]} />
              <Text style={[styles.livePillText, { color: connected ? '#15803d' : '#b91c1c' }]}>
                {connected ? 'LIVE' : 'OFF'}
              </Text>
            </View>
          </View>
          <Text style={[styles.screenSub, { color: colors.textMuted }]}>
            {activeOrders.length} active • {orders.length} total
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {/* Compact Date Pills */}
          <View style={[styles.dateGroup, { backgroundColor: colors.surfaceAlt }]}>
            {DATE_TABS.map(d => {
              const active = dateTab === d.key;
              return (
                <TouchableOpacity
                  key={d.key}
                  onPress={() => setDateTab(d.key)}
                  style={[styles.datePill, active && [styles.datePillActive, { backgroundColor: colors.surface }]]}
                >
                  <Text style={[styles.datePillText, { color: active ? colors.text : colors.textMuted }]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            onPress={() => setManualOrderTarget({ tableNumber: '', sessionId: null })}
            style={[styles.newOrderBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.85}
          >
            <Feather name="plus" size={14} color="#fff" />
            <Text style={styles.newOrderBtnText}>Order</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Compact Search + Filter Row */}
      <View style={[styles.filtersWrap, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.surfaceAlt }]}>
          <Feather name="search" size={14} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search table or dish..."
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => fetchOrders(dateTab, statusFilter, search)}
            returnKeyType="search"
            placeholderTextColor={colors.textMuted}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(''); fetchOrders(dateTab, statusFilter, ''); }}>
              <Feather name="x" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 14, gap: 6 }}
          style={{ marginTop: 8 }}
        >
          {STATUS_CHIPS.map(chip => {
            const active = statusFilter === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setStatusFilter(chip.key)}
              >
                <Text style={[styles.chipText, { color: active ? '#fff' : colors.textMuted }]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Orders Feed */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); fetchOrders(); }}
              colors={[colors.primary]}
            />
          }
        >
          {orders.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Feather name="inbox" size={44} color="#cbd5e1" />
              <Text style={[styles.emptyTitle, { color: colors.textMuted }]}>No orders found</Text>
              <Text style={styles.emptySub}>Try another date tab or filter</Text>
            </View>
          ) : (
            <>
              {activeOrders.length > 0 && (
                <>
                  <Text style={[styles.groupLabel, { color: colors.textMuted }]}>
                    ACTIVE ({activeOrders.length})
                  </Text>
                  {activeOrders.map(renderOrder)}
                </>
              )}
              {closedOrders.length > 0 && (
                <>
                  <Text style={[styles.groupLabel, { color: colors.textMuted, marginTop: activeOrders.length > 0 ? 12 : 0 }]}>
                    COMPLETED / CANCELLED ({closedOrders.length})
                  </Text>
                  {closedOrders.map(renderOrder)}
                </>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  screenTitle: { fontSize: 19, fontWeight: '900' },
  screenSub: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  livePillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  dateGroup: { flexDirection: 'row', padding: 3, borderRadius: 9, gap: 2 },
  datePill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7 },
  datePillActive: { borderWidth: 1, borderColor: '#e2e8f0' },
  datePillText: { fontSize: 11, fontWeight: '700' },
  newOrderBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9 },
  newOrderBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  filtersWrap: { paddingTop: 8, paddingBottom: 9, borderBottomWidth: 1 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput: { flex: 1, fontSize: 13, fontWeight: '500' },
  chip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, borderWidth: 1 },
  chipText: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyWrap: { alignItems: 'center', paddingTop: 70, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 12, color: '#94a3b8' },
  groupLabel: { fontSize: 11, fontWeight: '800', marginBottom: 8, paddingLeft: 4, letterSpacing: 0.5 },
  card: {
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderLeftWidth: 4,
  },
  cardClosed: { opacity: 0.72 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  tableLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flex: 1 },
  tableTitle: { fontSize: 15, fontWeight: '900' },
  metaInline: { fontSize: 11, fontWeight: '600' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  itemsBox: { borderRadius: 10, padding: 9, marginBottom: 9, gap: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  qtyText: { fontSize: 13, fontWeight: '900', minWidth: 24 },
  itemName: { flex: 1, fontSize: 13, fontWeight: '600' },
  itemNoteText: { fontSize: 11, color: '#b45309', fontStyle: 'italic', marginLeft: 31 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, paddingTop: 5, borderTopWidth: 1 },
  noteText: { fontSize: 11, color: '#92400e', fontStyle: 'italic', flex: 1 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemCountText: { fontSize: 12, fontWeight: '700' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addItemsBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  addItemsBtnText: { fontSize: 11, fontWeight: '800' },
  cancelBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#fef2f2' },
  cancelBtnText: { color: '#b91c1c', fontSize: 11, fontWeight: '800' },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 9 },
  actionBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
