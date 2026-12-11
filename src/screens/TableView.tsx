import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator, Modal, TextInput, Vibration, Alert, AppState
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import { showToast } from '../utils/toast';
import ManualOrderModal from '../components/ManualOrderModal';
import SettleBillModal from '../components/SettleBillModal';
import { useAppTheme } from '../theme';

type OrderStatus = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';

interface TableOrderItem {
  menuItemId: string;
  nameSnapshot: string;
  priceSnapshot: number;
  qty: number;
  note?: string;
}

interface TableOrder {
  _id: string;
  status: OrderStatus;
  items: TableOrderItem[];
  subtotal?: number;
  cgst?: number;
  sgst?: number;
  tax?: number;
  total?: number;
  note?: string;
  createdAt: string;
}

interface LiveTable {
  _id: string;
  tableId?: string;
  number: string;
  name: string;
  capacity: number;
  isCounter?: boolean;
  token?: string | null;
  status: 'FREE' | 'OCCUPIED' | 'BILL_PENDING';
  sessionId: string | null;
  sessionTotal?: number;
  sessionTotals?: {
    subtotal: number;
    cgst: number;
    sgst: number;
    tax: number;
    total: number;
  } | null;
  activeOrderCount: number;
  stageSummary?: {
    placed: number;
    accepted: number;
    preparing: number;
    ready: number;
    served: number;
  };
  oldestPendingAt?: string | null;
  openedAt: string | null;
  orders?: TableOrder[];
}

function timeOpen(dateStr: string | null | undefined) {
  if (!dateStr) return '';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function isUrgent(dateStr: string | null | undefined) {
  if (!dateStr) return false;
  return (Date.now() - new Date(dateStr).getTime()) / 60000 >= 12;
}

const STATUS_CONFIG = {
  FREE:         { bg: '#f0fdf4', border: '#86efac', dot: '#16a34a', label: 'Free' },
  OCCUPIED:     { bg: '#fff7ed', border: '#fdba74', dot: '#ea580c', label: 'Occupied' },
  BILL_PENDING: { bg: '#fef2f2', border: '#fca5a5', dot: '#e11d48', label: 'Bill Requested' },
};

const ORDER_STATUS_STYLE: Record<OrderStatus, { bg: string; text: string; label: string }> = {
  PLACED:    { bg: '#fef3c7', text: '#b45309', label: 'New' },
  ACCEPTED:  { bg: '#e0f2fe', text: '#0369a1', label: 'Accepted' },
  PREPARING: { bg: '#ffedd5', text: '#c2410c', label: 'Cooking' },
  READY:     { bg: '#f3e8ff', text: '#7e22ce', label: 'Ready' },
  SERVED:    { bg: '#dcfce7', text: '#15803d', label: 'Served' },
  CANCELLED: { bg: '#fee2e2', text: '#b91c1c', label: 'Cancelled' },
};

const NEXT_STAGE: Partial<Record<OrderStatus, { label: string; next: OrderStatus; color: string }>> = {
  PLACED:    { label: 'Accept', next: 'ACCEPTED', color: '#2563eb' },
  ACCEPTED:  { label: 'Start Prep', next: 'PREPARING', color: '#ea580c' },
  PREPARING: { label: 'Mark Ready', next: 'READY', color: '#7e22ce' },
  READY:     { label: 'Mark Served', next: 'SERVED', color: '#15803d' },
};

export default function TableView({ mode = 'admin' }: { mode?: 'admin' | 'waiter' }) {
  const { colors } = useAppTheme();
  const [tables, setTables] = useState<LiveTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  // Add Table modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [savingTable, setSavingTable] = useState(false);

  // Manual order & settle modal for selected table
  const [manualOrderTarget, setManualOrderTarget] = useState<{
    tableNumber: string;
    sessionId?: string | null;
  } | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    sessionId: string;
    tableNumber: string;
    subtotal: number;
    cgst: number;
    sgst: number;
    total: number;
  } | null>(null);

  const fetchTables = useCallback(async () => {
    try {
      const endpoint = mode === 'waiter' ? '/waiter/tables/live' : '/admin/tables/live';
      const { data } = await api.get(endpoint);
      setTables(data || []);
    } catch {
      showToast('Failed to load table status', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mode]);

  useEffect(() => {
    fetchTables();

    const socket = io(API_ORIGIN, {
      transports: ['websocket', 'polling'],
      auth: { token: getAuthToken() },
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const hid = getActiveHotelId();
      if (hid) socket.emit('join:hotel', hid);
    });
    socket.on('disconnect', () => setConnected(false));

    socket.on('kitchen:newOrder', (order: any) => {
      Vibration.vibrate([0, 220, 100, 220]);
      const isCounter = Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')));
      const label = isCounter
        ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
        : `Table ${order?.tableId?.number ?? ''}`;
      showToast(`🔔 New order on ${label}`, 'success');
      fetchTables();
    });

    socket.on('waiter:orderReady', (order: any) => {
      Vibration.vibrate([0, 200, 100, 200]);
      const isCounter = Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')));
      const label = isCounter
        ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
        : `Table ${order?.tableId?.number ?? ''}`;
      showToast(`🍽️ ${label} order READY!`, 'info');
      fetchTables();
    });

    socket.on('waiter:billRequested', () => {
      Vibration.vibrate([0, 250, 100, 250]);
      showToast('🧾 A table requested the bill!', 'info');
      fetchTables();
    });

    socket.on('kitchen:orderUpdated', fetchTables);
    socket.on('order:statusUpdated', fetchTables);
    socket.on('waiter:orderServed', fetchTables);
    socket.on('waiter:billSettled', fetchTables);

    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') fetchTables();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && !socket.connected) {
        fetchTables();
      }
    }, 30000);
    return () => {
      socket.disconnect();
      appSub.remove();
      clearInterval(interval);
    };
  }, [fetchTables]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchTables();
  };

  const handleCreateTable = async () => {
    if (!tableNumber.trim()) {
      showToast('Table number is required', 'error');
      return;
    }
    setSavingTable(true);
    try {
      await api.post('/admin/tables', {
        number: tableNumber.trim(),
        name: `Table ${tableNumber.trim()}`,
        capacity: Number(tableCapacity) || 4,
      });
      setShowAddModal(false);
      setTableNumber('');
      setTableCapacity('4');
      showToast('Table added successfully!', 'success');
      fetchTables();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to add table', 'error');
    } finally {
      setSavingTable(false);
    }
  };

  const handleOrderStatus = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      if (mode === 'waiter' && nextStatus === 'SERVED') {
        await api.patch(`/waiter/orders/${orderId}/serve`);
      } else {
        await api.patch(`/admin/orders/${orderId}/status`, { status: nextStatus });
      }
      showToast(
        nextStatus === 'CANCELLED' ? 'Order cancelled' : `Order → ${ORDER_STATUS_STYLE[nextStatus].label}`,
        nextStatus === 'CANCELLED' ? 'error' : 'success'
      );
      fetchTables();
    } catch {
      showToast('Failed to update order status', 'error');
    }
  };

  const openSettleModal = (table: LiveTable) => {
    if (!table.sessionId) return;
    const tOrders = table.orders || [];
    const sSub = Number(
      table.sessionTotals?.subtotal ??
        tOrders.reduce(
          (s, o) =>
            s + Number(o.subtotal || (o.items || []).reduce((a, it) => a + (it.priceSnapshot || 0) * (it.qty || 1), 0)),
          0
        )
    );
    const sCgst = Number(table.sessionTotals?.cgst ?? tOrders.reduce((s, o) => s + Number(o.cgst || 0), 0));
    const sSgst = Number(table.sessionTotals?.sgst ?? tOrders.reduce((s, o) => s + Number(o.sgst || 0), 0));
    const sTotal = Number(table.sessionTotals?.total ?? table.sessionTotal ?? (sSub + sCgst + sSgst));
    setSelectedTableId(null);
    setSettleTarget({
      sessionId: table.sessionId,
      tableNumber: table.isCounter ? (table.name || table.number) : table.number,
      subtotal: sSub,
      cgst: sCgst,
      sgst: sSgst,
      total: sTotal,
    });
  };

  const selectedTable = tables.find(t => t._id === selectedTableId) || null;
  const diningTables = tables.filter(t => !t.isCounter);
  const freeCount     = diningTables.filter(t => t.status === 'FREE').length;
  const occupiedCount = tables.filter(t => t.status === 'OCCUPIED').length;
  const billCount     = tables.filter(t => t.status === 'BILL_PENDING').length;

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ManualOrderModal
        visible={manualOrderTarget !== null}
        defaultTableNumber={manualOrderTarget?.tableNumber || undefined}
        defaultSessionId={manualOrderTarget?.sessionId || null}
        onClose={() => setManualOrderTarget(null)}
        onOrderCreated={fetchTables}
        mode={mode}
      />
      <SettleBillModal
        visible={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        sessionId={settleTarget?.sessionId || null}
        tableNumber={settleTarget?.tableNumber || ''}
        subtotal={settleTarget?.subtotal || 0}
        cgst={settleTarget?.cgst || 0}
        sgst={settleTarget?.sgst || 0}
        total={settleTarget?.total || 0}
        mode={mode}
        onSettled={fetchTables}
      />

      {/* Live Socket Status Strip */}
      <View style={[styles.liveBar, { backgroundColor: connected ? '#ecfdf5' : '#fef2f2' }]}>
        <View style={[styles.liveDot, { backgroundColor: connected ? '#10b981' : '#ef4444' }]} />
        <Text style={[styles.liveText, { color: connected ? '#065f46' : '#991b1b' }]}>
          {connected ? 'Live Floor Sync • Instant Table Updates' : 'Reconnecting live floor...'}
        </Text>
      </View>

      {/* Top Action Header */}
      <View style={[styles.topHeader, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.topTitle, { color: colors.text }]}>Floor Tables ({tables.length})</Text>
          <Text style={[styles.topSub, { color: colors.textMuted }]}>Tap any table to track & manage orders</Text>
        </View>
        {mode !== 'waiter' && (
          <TouchableOpacity
            style={[styles.addTableBtn, { backgroundColor: colors.primary }]}
            onPress={() => setShowAddModal(true)}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={15} color="#fff" />
            <Text style={styles.addTableBtnText}>Add Table</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Summary Bar */}
      <View style={[styles.summaryBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.summaryItem}>
          <View style={[styles.summaryDot, { backgroundColor: '#16a34a' }]} />
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Free</Text>
          <Text style={[styles.summaryCount, { color: colors.text }]}>{freeCount}</Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
        <View style={styles.summaryItem}>
          <View style={[styles.summaryDot, { backgroundColor: '#ea580c' }]} />
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Occupied</Text>
          <Text style={[styles.summaryCount, { color: colors.text }]}>{occupiedCount}</Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
        <View style={styles.summaryItem}>
          <View style={[styles.summaryDot, { backgroundColor: '#e11d48' }]} />
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Bill Pending</Text>
          <Text style={[styles.summaryCount, { color: colors.text }]}>{billCount}</Text>
        </View>
      </View>

      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.grid}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        {tables.length === 0 && (
          <View style={styles.emptyWrap}>
            <Feather name="layout" size={40} color="#d1d5db" />
            <Text style={styles.emptyText}>No tables found</Text>
            <Text style={styles.emptySub}>Tap "+ Add Table" above to create your first table</Text>
          </View>
        )}

        {tables.map(table => {
          const cfg = STATUS_CONFIG[table.status];
          const s = table.stageSummary;
          const urgent = isUrgent(table.oldestPendingAt);

          return (
            <TouchableOpacity
              key={table._id}
              style={[styles.tableCard, { backgroundColor: cfg.bg, borderColor: urgent ? '#ef4444' : cfg.border }]}
              onPress={() => setSelectedTableId(table._id)}
              activeOpacity={0.82}
            >
              <View style={styles.tableCardTop}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <View style={[styles.statusDot, { backgroundColor: table.isCounter && table.status === 'OCCUPIED' ? '#d97706' : cfg.dot }]} />
                  <Text style={styles.tableNum} numberOfLines={1}>
                    {table.isCounter ? (table.name || table.number) : `Table ${table.number}`}
                  </Text>
                </View>
                {table.status !== 'FREE' && table.openedAt ? (
                  <Text style={[styles.waitBadge, urgent && styles.waitBadgeUrgent]}>
                    {timeOpen(table.openedAt)}
                  </Text>
                ) : null}
              </View>

              {table.status !== 'FREE' ? (
                <View style={styles.stageRow}>
                  {s && s.ready > 0 && (
                    <View style={[styles.stagePill, { backgroundColor: '#f3e8ff' }]}>
                      <Text style={[styles.stagePillText, { color: '#7e22ce' }]}>{s.ready} Ready!</Text>
                    </View>
                  )}
                  {s && s.placed > 0 && (
                    <View style={[styles.stagePill, { backgroundColor: '#fef3c7' }]}>
                      <Text style={[styles.stagePillText, { color: '#b45309' }]}>{s.placed} New</Text>
                    </View>
                  )}
                  {s && (s.preparing + s.accepted) > 0 && (
                    <View style={[styles.stagePill, { backgroundColor: '#ffedd5' }]}>
                      <Text style={[styles.stagePillText, { color: '#c2410c' }]}>{s.preparing + s.accepted} Prep</Text>
                    </View>
                  )}
                  {s && s.ready === 0 && s.placed === 0 && (s.preparing + s.accepted) === 0 && (
                    <View style={[styles.stagePill, { backgroundColor: '#dcfce7' }]}>
                      <Text style={[styles.stagePillText, { color: '#15803d' }]}>
                        {table.status === 'BILL_PENDING' ? 'Bill Asked' : 'All Served'}
                      </Text>
                    </View>
                  )}
                </View>
              ) : (
                <>
                  <Text style={[styles.tableStatus, { color: '#16a34a' }]}>Available</Text>
                  <Text style={styles.tableTime}>{table.capacity} Seats</Text>
                </>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Rich Table Orders Bottom Sheet */}
      <Modal visible={!!selectedTable} transparent animationType="slide" onRequestClose={() => setSelectedTableId(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedTableId(null)} />
        <View style={[styles.modalSheet, { backgroundColor: colors.surface }]}>
          {selectedTable && (() => {
            const cfg = STATUS_CONFIG[selectedTable.status];
            const tableOrders = selectedTable.orders || [];
            return (
              <>
                <View style={styles.modalHandle} />
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>
                      {selectedTable.isCounter ? (selectedTable.name || selectedTable.number) : `Table ${selectedTable.number}`}
                    </Text>
                    <Text style={[styles.modalStatus, { color: cfg.dot }]}>
                      {cfg.label} • {selectedTable.isCounter ? 'Walk-in / Parcel' : `${selectedTable.capacity} Seats`}
                      {selectedTable.openedAt ? ` • Open ${timeOpen(selectedTable.openedAt)}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedTableId(null)} style={{ padding: 4 }}>
                    <Feather name="x" size={22} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
                  {selectedTable.status === 'FREE' || tableOrders.length === 0 ? (
                    <View style={styles.freeMsgWrap}>
                      <Feather name="check-circle" size={40} color="#22c55e" />
                      <Text style={styles.freeMsgText}>
                        {selectedTable.status === 'FREE' ? 'Table is available for guests' : 'No orders on this session yet'}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 10, paddingBottom: 8 }}>
                      {tableOrders.map((order) => {
                        const sc = ORDER_STATUS_STYLE[order.status];
                        const nextAction = NEXT_STAGE[order.status];
                        const canCancel = ['PLACED', 'ACCEPTED'].includes(order.status);

                        return (
                          <View
                            key={order._id}
                            style={[styles.orderBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                          >
                            <View style={styles.orderBoxTop}>
                              <Text style={[styles.orderMeta, { color: colors.textMuted }]}>
                                #{order._id.slice(-6).toUpperCase()} • {timeOpen(order.createdAt)} ago
                              </Text>
                              <View style={[styles.orderBadge, { backgroundColor: sc.bg }]}>
                                <Text style={[styles.orderBadgeText, { color: sc.text }]}>{sc.label}</Text>
                              </View>
                            </View>

                            <View style={{ gap: 4, marginVertical: 6 }}>
                              {order.items.map((item, idx) => (
                                <View key={idx}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={[styles.orderItemText, { color: colors.text, flex: 1 }]}>
                                      <Text style={{ fontWeight: '900', color: colors.primary }}>{item.qty}× </Text>
                                      {item.nameSnapshot}
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
                                      ₹{((item.priceSnapshot || 0) * (item.qty || 1)).toFixed(0)}
                                    </Text>
                                  </View>
                                  {item.note ? (
                                    <Text style={styles.orderItemNote}>Note: {item.note}</Text>
                                  ) : null}
                                </View>
                              ))}
                              {order.note ? (
                                <Text style={styles.orderLevelNote}>Order Note: "{order.note}"</Text>
                              ) : null}
                              {(() => {
                                const sub = Number(order.subtotal || (order.items || []).reduce((acc, it) => acc + (it.priceSnapshot || 0) * (it.qty || 1), 0));
                                const cgst = Number(order.cgst || 0);
                                const sgst = Number(order.sgst || 0);
                                const tax = Number(order.tax ?? (cgst + sgst));
                                const tot = Number(order.total || (sub + tax));
                                return (
                                  <View style={{ marginTop: 4, paddingTop: 5, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={{ fontSize: 10.5, color: colors.textMuted, fontWeight: '600' }}>
                                      Sub ₹{sub.toFixed(2)}{tax > 0 ? ` • CGST ₹${cgst.toFixed(2)} • SGST ₹${sgst.toFixed(2)}` : ''}
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: colors.text }}>
                                      ₹{tot.toFixed(2)}
                                    </Text>
                                  </View>
                                );
                              })()}
                            </View>

                            {(mode === 'waiter'
                              ? nextAction?.next === 'SERVED'
                              : Boolean(nextAction || canCancel)) && (
                              <View style={styles.orderBtnRow}>
                                {nextAction && (mode !== 'waiter' || nextAction.next === 'SERVED') && (
                                  <TouchableOpacity
                                    onPress={() => handleOrderStatus(order._id, nextAction.next)}
                                    style={[styles.orderBtn, { backgroundColor: nextAction.color }]}
                                  >
                                    <Text style={styles.orderBtnText}>{nextAction.label}</Text>
                                  </TouchableOpacity>
                                )}
                                {mode !== 'waiter' && canCancel && (
                                  <TouchableOpacity
                                    onPress={() =>
                                      Alert.alert('Cancel Order', 'Cancel this order?', [
                                        { text: 'No', style: 'cancel' },
                                        { text: 'Cancel Order', style: 'destructive', onPress: () => handleOrderStatus(order._id, 'CANCELLED') },
                                      ])
                                    }
                                    style={[styles.orderBtn, { backgroundColor: '#fee2e2' }]}
                                  >
                                    <Text style={[styles.orderBtnText, { color: '#b91c1c' }]}>Cancel</Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </ScrollView>

                {selectedTable.status !== 'FREE' && tableOrders.length > 0 && (() => {
                  const sSub = Number(selectedTable.sessionTotals?.subtotal ?? tableOrders.reduce((s, o) => s + Number(o.subtotal || (o.items || []).reduce((a, it) => a + (it.priceSnapshot || 0) * (it.qty || 1), 0)), 0));
                  const sCgst = Number(selectedTable.sessionTotals?.cgst ?? tableOrders.reduce((s, o) => s + Number(o.cgst || 0), 0));
                  const sSgst = Number(selectedTable.sessionTotals?.sgst ?? tableOrders.reduce((s, o) => s + Number(o.sgst || 0), 0));
                  const sTotal = Number(selectedTable.sessionTotals?.total ?? selectedTable.sessionTotal ?? (sSub + sCgst + sSgst));
                  return (
                    <View style={{ backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, marginTop: 8, gap: 3 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>Table Bill Breakdown</Text>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted }}>
                          Sub ₹{sSub.toFixed(2)}
                          {(sCgst + sSgst) > 0 ? ` + CGST ₹${sCgst.toFixed(2)} + SGST ₹${sSgst.toFixed(2)}` : ''}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>Session Total</Text>
                        <Text style={{ fontSize: 15, fontWeight: '900', color: colors.primary }}>₹{sTotal.toFixed(2)}</Text>
                      </View>
                    </View>
                  );
                })()}

                {/* Bottom Action Footer */}
                <View style={[styles.sheetFooter, { borderTopColor: colors.border }]}>
                  <TouchableOpacity
                    style={[styles.sheetActionBtn, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      const num = selectedTable.isCounter ? 'Counter' : selectedTable.number;
                      const sid = selectedTable.isCounter ? selectedTable.sessionId : null;
                      setSelectedTableId(null);
                      setManualOrderTarget({ tableNumber: num, sessionId: sid });
                    }}
                  >
                    <Feather name="plus" size={16} color="#fff" />
                    <Text style={styles.sheetActionText}>
                      {selectedTable.status === 'FREE' ? 'Punch Order' : 'Add Items'}
                    </Text>
                  </TouchableOpacity>

                  {selectedTable.status !== 'FREE' && selectedTable.sessionId && (
                    <TouchableOpacity
                      style={[styles.sheetActionBtn, { backgroundColor: '#0f172a' }]}
                      onPress={() => openSettleModal(selectedTable)}
                    >
                      <Feather name="check-square" size={15} color="#fff" />
                      <Text style={styles.sheetActionText}>Close &amp; Bill</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            );
          })()}
        </View>
      </Modal>

      {/* Add Table Modal */}
      <Modal visible={showAddModal} transparent animationType="fade" onRequestClose={() => setShowAddModal(false)}>
        <View style={styles.addOverlay}>
          <View style={[styles.addCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.addTitle, { color: colors.text }]}>Add New Table</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Feather name="x" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Table Number *</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
              placeholder="e.g., 1, 2, 12A"
              placeholderTextColor={colors.textMuted}
              value={tableNumber}
              onChangeText={setTableNumber}
            />

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Seating Capacity</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
              placeholder="4"
              placeholderTextColor={colors.textMuted}
              value={tableCapacity}
              onChangeText={setTableCapacity}
              keyboardType="numeric"
            />

            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.primary }, savingTable && { opacity: 0.6 }]}
              onPress={handleCreateTable}
              disabled={savingTable}
            >
              {savingTable
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.saveBtnText}>Save Table</Text>
              }
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  liveBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveText: { fontSize: 11, fontWeight: '700' },
  topHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1,
  },
  topTitle: { fontSize: 17, fontWeight: '800' },
  topSub: { fontSize: 11, marginTop: 1 },
  addTableBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
  },
  addTableBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  summaryBar: {
    flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 16,
    borderBottomWidth: 1, alignItems: 'center', justifyContent: 'space-around',
  },
  summaryItem: { alignItems: 'center', gap: 4, flex: 1 },
  summaryDot: { width: 10, height: 10, borderRadius: 5 },
  summaryLabel: { fontSize: 11, fontWeight: '600' },
  summaryCount: { fontSize: 20, fontWeight: '900' },
  summaryDivider: { width: 1, height: 32 },
  scroll: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 12 },
  tableCard: {
    width: '47%', borderRadius: 16, borderWidth: 1.5,
    padding: 13, gap: 4, minHeight: 116,
  },
  tableCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  tableNum: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  waitBadge: { fontSize: 10, fontWeight: '800', color: '#64748b', backgroundColor: 'rgba(255,255,255,0.8)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  waitBadgeUrgent: { color: '#b91c1c', backgroundColor: '#fee2e2' },
  tableName: { fontSize: 12, color: '#475569', fontWeight: '600' },
  stageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  stagePill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
  stagePillText: { fontSize: 10, fontWeight: '800' },
  tableStatus: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  tableTime: { fontSize: 11, color: '#64748b' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 10, width: '100%' },
  emptyText: { fontSize: 18, fontWeight: '700', color: '#9ca3af' },
  emptySub: { fontSize: 13, color: '#94a3b8', textAlign: 'center', paddingHorizontal: 24 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  modalSheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 18, paddingBottom: 28, borderTopWidth: 1, borderTopColor: '#e2e8f0',
  },
  modalHandle: { width: 40, height: 4, backgroundColor: '#cbd5e1', borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  modalTitle: { fontSize: 19, fontWeight: '900' },
  modalStatus: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  freeMsgWrap: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  freeMsgText: { fontSize: 15, fontWeight: '600', color: '#16a34a' },
  orderBox: { borderRadius: 14, padding: 12, borderWidth: 1 },
  orderBoxTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderMeta: { fontSize: 11, fontWeight: '600', fontFamily: 'monospace' },
  orderBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  orderBadgeText: { fontSize: 10, fontWeight: '800' },
  orderItemText: { fontSize: 13, fontWeight: '600' },
  orderItemNote: { fontSize: 11, color: '#b45309', fontStyle: 'italic', marginLeft: 18 },
  orderLevelNote: { fontSize: 11, color: '#92400e', backgroundColor: '#fef3c7', padding: 6, borderRadius: 6, marginTop: 4 },
  orderBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  orderBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  orderBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  sheetFooter: { flexDirection: 'row', gap: 10, paddingTop: 12, marginTop: 8, borderTopWidth: 1 },
  sheetActionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 12 },
  sheetActionText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  addOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  addCard: { borderRadius: 20, padding: 20 },
  addTitle: { fontSize: 18, fontWeight: '900' },
  inputLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', marginBottom: 4, marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  saveBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 18 },
  saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
