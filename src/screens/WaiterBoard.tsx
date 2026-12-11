import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl, AppState
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import { showToast } from '../utils/toast';
import { playAlertSound } from '../utils/alertSound';
import ManualOrderModal from '../components/ManualOrderModal';
import SettleBillModal from '../components/SettleBillModal';
import { useAppTheme } from '../theme';

interface BillRequestSession {
  _id: string;
  tableId?: { _id: string; number: string; name?: string } | null;
  status: string;
  billRequestedAt?: string;
  openedAt?: string;
  totals?: {
    subtotal?: number;
    cgst?: number;
    sgst?: number;
    tax?: number;
    total?: number;
  };
}

function formatBillAge(dateStr?: string) {
  if (!dateStr) return 'Just now';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1m ago';
  return `${mins}m ago`;
}

export default function WaiterBoard() {
  const { colors } = useAppTheme();
  const [orders, setOrders] = useState<any[]>([]);
  const [billRequests, setBillRequests] = useState<BillRequestSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [manualOrderOpen, setManualOrderOpen] = useState(false);
  const [settleTarget, setSettleTarget] = useState<{
    sessionId: string;
    tableNumber: string;
    subtotal: number;
    cgst: number;
    sgst: number;
    total: number;
  } | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const fetchOrders = async () => {
    try {
      const [ordersRes, billReqRes] = await Promise.all([
        api.get('/waiter/orders'),
        api.get('/waiter/bill-requests').catch(() => ({ data: [] })),
      ]);
      setOrders(ordersRes.data || []);
      setBillRequests(billReqRes.data || []);
    } catch {
      showToast('Failed to load ready orders', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchOrders();

    const socket = io(API_ORIGIN, {
      transports: ['websocket', 'polling'],
      auth: { token: getAuthToken() },
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const hotelId = getActiveHotelId();
      if (hotelId) socket.emit('join:hotel', hotelId);
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('waiter:orderReady', (order: any) => {
      playAlertSound('ready', [0, 250, 100, 250]);
      const isCounter = Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')));
      const label = isCounter
        ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
        : `Table ${order?.tableId?.number ?? ''}`;
      showToast(`🍽️ ${label} order is READY!`, 'success');
      fetchOrders();
    });

    socket.on('waiter:billRequested', (payload: any) => {
      playAlertSound('bill', [0, 300, 100, 300]);
      const tbl = payload?.tableNumber || payload?.tableName || '';
      const label = /^counter/i.test(String(tbl)) ? tbl : `Table ${tbl}`;
      showToast(tbl ? `🧾 ${label} requested the bill!` : '🧾 A table requested the bill!', 'info');
      fetchOrders();
    });

    socket.on('waiter:billSettled', () => {
      fetchOrders();
    });

    socket.on('waiter:orderServed', (served: any) => {
      setOrders(prev => prev.filter(o => o._id !== served?._id));
    });

    socket.on('order:statusUpdated', () => {
      fetchOrders();
    });

    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') fetchOrders();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && !socket.connected) {
        fetchOrders();
      }
    }, 30000);
    return () => {
      socket.disconnect();
      appSub.remove();
      clearInterval(interval);
    };
  }, []);

  const markServed = async (orderId: string) => {
    try {
      await api.patch(`/waiter/orders/${orderId}/serve`);
      setOrders(prev => prev.filter(o => o._id !== orderId));
      showToast('✅ Order marked Served!', 'success');
    } catch {
      showToast('Failed to mark order served', 'error');
    }
  };

  const handleSettleBill = (order: any) => {
    const sid = typeof order?.sessionId === 'object' ? order?.sessionId?._id : order?.sessionId;
    if (!sid) return;
    const rawNum = order?.tableId?.number || 'Direct';
    const sessObj = typeof order?.sessionId === 'object' ? order?.sessionId : null;
    const isCounter = Boolean(sessObj?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(rawNum)));
    const tblLabel = isCounter ? (sessObj?.token ? `Counter ${sessObj.token}` : 'Counter') : rawNum;
    setSettleTarget({
      sessionId: sid,
      tableNumber: tblLabel,
      subtotal: Number(order?.sessionId?.totals?.subtotal ?? order?.subtotal ?? 0),
      cgst: Number(order?.sessionId?.totals?.cgst ?? order?.cgst ?? 0),
      sgst: Number(order?.sessionId?.totals?.sgst ?? order?.sgst ?? 0),
      total: Number(order?.sessionId?.totals?.total ?? order?.total ?? 0),
    });
  };

  const handleSettleRequestedSession = (session: BillRequestSession) => {
    const rawNum = session.tableId?.number || session.tableId?.name || 'Direct';
    const isCounter = Boolean((session as any).isCounter || /^(counter|takeaway|parcel)$/i.test(String(rawNum)));
    const tblLabel = isCounter ? ((session as any).token ? `Counter ${(session as any).token}` : 'Counter') : rawNum;
    setSettleTarget({
      sessionId: session._id,
      tableNumber: tblLabel,
      subtotal: Number(session.totals?.subtotal ?? 0),
      cgst: Number(session.totals?.cgst ?? 0),
      sgst: Number(session.totals?.sgst ?? 0),
      total: Number(session.totals?.total ?? 0),
    });
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#10b981" /></View>;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ManualOrderModal
        visible={manualOrderOpen}
        onClose={() => setManualOrderOpen(false)}
        onOrderCreated={fetchOrders}
        mode="waiter"
      />
      <SettleBillModal
        visible={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        sessionId={settleTarget?.sessionId || null}
        tableNumber={settleTarget?.tableNumber || 'Direct'}
        subtotal={settleTarget?.subtotal || 0}
        cgst={settleTarget?.cgst || 0}
        sgst={settleTarget?.sgst || 0}
        total={settleTarget?.total || 0}
        mode="waiter"
        onSettled={fetchOrders}
      />

      <View style={[styles.connBar, { backgroundColor: connected ? '#ecfdf5' : '#fef2f2', justifyContent: 'space-between' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.connDot, { backgroundColor: connected ? '#10b981' : '#ef4444' }]} />
          <Text style={[styles.connText, { color: connected ? '#065f46' : '#991b1b' }]}>
            {connected ? 'Live Floor Feed' : 'Reconnecting...'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setManualOrderOpen(true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
          activeOpacity={0.85}
        >
          <Feather name="plus" size={13} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>New Order</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={[styles.container, { backgroundColor: colors.bg }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchOrders(); }}
            colors={['#10b981']}
          />
        }
      >
        {billRequests.length > 0 ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={[styles.title, { color: '#be123c' }]}>Bill Requests ({billRequests.length})</Text>
            {billRequests.map((sess) => {
              const tNum = sess.tableId?.number || sess.tableId?.name || 'Table';
              const isCounter = /^(counter|takeaway|parcel)$/i.test(String(tNum));
              return (
                <View key={sess._id} style={[styles.billReqCard, { backgroundColor: colors.surface }]}>
                  <View style={styles.billReqTop}>
                    <View>
                      <Text style={[styles.tableText, { color: colors.text }]}>
                        {isCounter
                          ? ((sess as any).token ? `Counter ${(sess as any).token}` : 'Counter / Parcel')
                          : `Table ${tNum}`}
                      </Text>
                      <Text style={{ fontSize: 12, color: '#be123c', fontWeight: '700', marginTop: 2 }}>
                        Requested {formatBillAge(sess.billRequestedAt || sess.openedAt)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.billReqBadge}>BILL REQUESTED</Text>
                      <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text, marginTop: 4 }}>
                        ₹{Number(sess.totals?.total || 0).toFixed(2)}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.billReqActionBtn}
                    onPress={() => handleSettleRequestedSession(sess)}
                    activeOpacity={0.85}
                  >
                    <Feather name="credit-card" size={15} color="#fff" />
                    <Text style={styles.btnText}>Collect Payment &amp; Send Bill</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        ) : null}

        <Text style={[styles.title, { color: colors.text }]}>Ready to Serve ({orders.length})</Text>
        {orders.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Feather name="check-circle" size={40} color="#d1d5db" />
            <Text style={styles.empty}>No orders ready right now</Text>
          </View>
        ) : null}

        {orders.map(order => (
          <View key={order._id} style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.header}>
              <Text style={[styles.tableText, { color: colors.text }]}>
                {Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')))
                  ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
                  : `Table ${order.tableId?.number ?? '—'}`}
              </Text>
              <Text style={styles.readyBadge}>READY</Text>
            </View>

            <View style={styles.items}>
              {order.items.map((item: any, i: number) => (
                <View key={i} style={{ marginBottom: 4 }}>
                  <Text style={[styles.itemText, { color: colors.text }]}>{item.qty}× {item.nameSnapshot}</Text>
                  {item.note ? (
                    <Text style={{ fontSize: 12, color: '#b45309', fontStyle: 'italic' }}>
                      Note: {item.note}
                    </Text>
                  ) : null}
                </View>
              ))}
              {order.note ? (
                <Text style={{ fontSize: 12, color: '#92400e', backgroundColor: '#fef3c7', padding: 6, borderRadius: 6, marginTop: 4 }}>
                  Order Note: {order.note}
                </Text>
              ) : null}
            </View>

            <View style={styles.actions}>
              <TouchableOpacity style={styles.btnSettle} onPress={() => handleSettleBill(order)}>
                <Text style={styles.btnText}>Close Table</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.btn} onPress={() => markServed(order._id)}>
                <Text style={styles.btnText}>Mark Served</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  connBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  connText: { fontSize: 12, fontWeight: '700' },
  container: { flex: 1, padding: 12 },
  title: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 12, paddingLeft: 4 },
  emptyWrap: { alignItems: 'center', marginTop: 70, gap: 10 },
  empty: { textAlign: 'center', color: '#9ca3af', fontWeight: '600', fontSize: 15 },
  card: { backgroundColor: '#fff', padding: 15, borderRadius: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb', borderLeftWidth: 4, borderLeftColor: '#10b981' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderBottomWidth: 1, borderBottomColor: '#f3f4f6', paddingBottom: 10 },
  tableText: { fontWeight: '800', fontSize: 18, color: '#0f172a' },
  readyBadge: { backgroundColor: '#dcfce7', color: '#15803d', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  items: { marginBottom: 15, gap: 4 },
  itemText: { fontSize: 15, fontWeight: '600', color: '#374151' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  btn: { flex: 1, alignItems: 'center', backgroundColor: '#10b981', paddingVertical: 11, borderRadius: 10 },
  btnSettle: { flex: 1, alignItems: 'center', backgroundColor: '#f59e0b', paddingVertical: 11, borderRadius: 10 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  billReqCard: {
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#fecdd3',
    borderLeftWidth: 4,
    borderLeftColor: '#e11d48',
  },
  billReqTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  billReqBadge: {
    backgroundColor: '#ffe4e6',
    color: '#be123c',
    fontSize: 10,
    fontWeight: '900',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  billReqActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#e11d48',
    paddingVertical: 11,
    borderRadius: 10,
  },
});
