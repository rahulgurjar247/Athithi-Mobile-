import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Vibration, AppState } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';

interface OrderItem {
  menuItemId: string;
  nameSnapshot: string;
  priceSnapshot: number;
  qty: number;
  note?: string;
}

interface Order {
  _id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'READY';
  tableId?: { number: string; name: string };
  sessionId?: { _id?: string; token?: string | null; isCounter?: boolean } | string;
  items: OrderItem[];
  note?: string;
  createdAt: string;
}

function formatOrderTableLabel(order?: Partial<Order> | null): string {
  const rawNum = order?.tableId?.number;
  const sess = typeof order?.sessionId === 'object' ? order?.sessionId : null;
  const isCounter = Boolean(sess?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(rawNum || '')));
  if (isCounter) {
    return sess?.token ? `Counter ${sess.token}` : 'Counter / Parcel';
  }
  return `Table ${rawNum ?? '—'}`;
}

// How long ago an order was placed (human-readable)
function timeAgo(dateStr: string) {
  const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 min ago';
  return `${mins} mins ago`;
}

// Color urgency based on time
function urgencyColor(dateStr: string, status: string): string {
  if (status === 'READY') return '#10b981';
  const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (mins < 5) return '#10b981';   // Green — fresh
  if (mins < 12) return '#f59e0b';  // Yellow — getting late
  return '#ef4444';                 // Red — urgent
}

export default function KitchenBoard() {
  const { colors } = useAppTheme();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const prevOrderIds = useRef<Set<string>>(new Set());

  const fetchOrders = async () => {
    try {
      const { data } = await api.get('/kitchen/orders');
      // Detect NEW orders to alert chef
      const incoming = data as Order[];
      const newOnes = incoming.filter(o => !prevOrderIds.current.has(o._id) && ['PLACED', 'ACCEPTED'].includes(o.status));
      if (newOnes.length > 0 && prevOrderIds.current.size > 0) {
        // Vibrate + Toast alert for kitchen staff
        Vibration.vibrate([0, 300, 100, 300, 100, 300]);
        showToast(`🔔 ${newOnes.length} New Order${newOnes.length > 1 ? 's' : ''}!`, 'success');
      }
      prevOrderIds.current = new Set(incoming.map(o => o._id));
      setOrders(incoming);
    } catch {
      // silent — socket handles realtime, polling is backup
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();

    // Socket.IO realtime connection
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

    socket.on('disconnect', () => {
      setConnected(false);
    });

    // Real-time new order event from backend
    socket.on('kitchen:newOrder', (order: Order) => {
      if (!prevOrderIds.current.has(order._id)) {
        prevOrderIds.current.add(order._id);
        Vibration.vibrate([0, 400, 100, 400, 100, 400]);
        showToast(`🔔 New Order — ${formatOrderTableLabel(order)}`, 'success');
      }
      setOrders(prev => (prev.find(o => o._id === order._id) ? prev : [order, ...prev]));
    });

    // Real-time status update (covers Kitchen, Admin & Waiter transitions)
    socket.on('kitchen:orderUpdated', (updated: Order) => {
      setOrders(prev => {
        if (['SERVED', 'CANCELLED'].includes(updated.status)) {
          return prev.filter(o => o._id !== updated._id);
        }
        return prev.map(o => o._id === updated._id ? updated : o);
      });
    });

    // Fallback polling only when Socket.IO is disconnected and app is in foreground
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

  const updateStatus = async (orderId: string, status: string) => {
    try {
      await api.patch(`/kitchen/orders/${orderId}/status`, { status });
      // Optimistic UI update — socket will confirm
      setOrders(prev => prev.map(o => o._id === orderId ? { ...o, status: status as Order['status'] } : o));
      if (status === 'READY') {
        showToast('✅ Order marked Ready!', 'success');
      }
    } catch {
      showToast('Failed to update order status', 'error');
      fetchOrders(); // Re-sync on error
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#0ea5e9" /></View>;
  }

  const activeOrders = orders.filter(o => o.status !== 'READY');
  const readyOrders = orders.filter(o => o.status === 'READY');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Connection Status Bar */}
      <View style={[styles.connBar, { backgroundColor: connected ? '#ecfdf5' : '#fef2f2' }]}>
        <View style={[styles.connDot, { backgroundColor: connected ? '#10b981' : '#ef4444' }]} />
        <Text style={[styles.connText, { color: connected ? '#065f46' : '#991b1b' }]}>
          {connected ? 'Live Kitchen Feed' : 'Reconnecting...'}
        </Text>
      </View>

      <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={{ paddingBottom: 20 }}>
        {orders.length === 0 && (
          <View style={styles.emptyWrap}>
            <Feather name="coffee" size={40} color="#d1d5db" />
            <Text style={styles.empty}>No active orders</Text>
            <Text style={styles.emptySub}>New orders will appear here automatically</Text>
          </View>
        )}

        {/* Active Orders */}
        {activeOrders.map(order => {
          const urgency = urgencyColor(order.createdAt, order.status);
          return (
            <View key={order._id} style={[styles.card, { borderLeftColor: urgency, borderLeftWidth: 4 }]}>
              <View style={styles.cardHeader}>
                <View style={styles.tableRow}>
                  <Feather name="layout" size={16} color="#374151" />
                  <Text style={styles.tableText}>{formatOrderTableLabel(order)}</Text>
                </View>
                <View style={styles.rightMeta}>
                  <Text style={[styles.timeText, { color: urgency }]}>{timeAgo(order.createdAt)}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: urgency + '22' }]}>
                    <Text style={[styles.statusText, { color: urgency }]}>{order.status}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.items}>
                {order.items.map((item, i) => (
                  <View key={i} style={styles.itemRow}>
                    <View style={styles.qtyBadge}><Text style={styles.qtyText}>{item.qty}×</Text></View>
                    <Text style={styles.itemName}>{item.nameSnapshot}</Text>
                    {item.note ? <Text style={styles.itemNote}>({item.note})</Text> : null}
                  </View>
                ))}
                {order.note ? (
                  <View style={styles.orderNote}>
                    <Feather name="message-square" size={12} color="#92400e" />
                    <Text style={styles.orderNoteText}>{order.note}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.actions}>
                {order.status === 'PLACED' && (
                  <TouchableOpacity style={[styles.btn, styles.btnAccept]} onPress={() => updateStatus(order._id, 'ACCEPTED')}>
                    <Feather name="check" size={14} color="#fff" />
                    <Text style={styles.btnText}>Accept</Text>
                  </TouchableOpacity>
                )}
                {order.status === 'ACCEPTED' && (
                  <TouchableOpacity style={[styles.btn, styles.btnPreparing]} onPress={() => updateStatus(order._id, 'PREPARING')}>
                    <Feather name="zap" size={14} color="#fff" />
                    <Text style={styles.btnText}>Start Preparing</Text>
                  </TouchableOpacity>
                )}
                {order.status === 'PREPARING' && (
                  <TouchableOpacity style={[styles.btn, styles.btnReady]} onPress={() => updateStatus(order._id, 'READY')}>
                    <Feather name="bell" size={14} color="#fff" />
                    <Text style={styles.btnText}>Mark Ready</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}

        {/* Ready Orders (collapsed at bottom) */}
        {readyOrders.length > 0 && (
          <View style={styles.readySection}>
            <Text style={styles.readyHeader}>✅ Ready to Serve ({readyOrders.length})</Text>
            {readyOrders.map(order => (
              <View key={order._id} style={[styles.card, styles.cardReady]}>
                <View style={styles.cardHeader}>
                  <Text style={styles.tableText}>{formatOrderTableLabel(order)}</Text>
                  <Text style={{ color: '#10b981', fontWeight: '700', fontSize: 13 }}>READY</Text>
                </View>
                <View style={styles.items}>
                  {order.items.map((item, i) => (
                    <Text key={i} style={[styles.itemName, { color: '#6b7280' }]}>{item.qty}× {item.nameSnapshot}</Text>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  connBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  connText: { fontSize: 12, fontWeight: '700' },
  container: { flex: 1, backgroundColor: '#f3f4f6', padding: 12 },
  emptyWrap: { alignItems: 'center', marginTop: 80, gap: 10 },
  empty: { fontSize: 18, fontWeight: '700', color: '#9ca3af' },
  emptySub: { fontSize: 13, color: '#d1d5db' },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  cardReady: { opacity: 0.7, borderLeftWidth: 4, borderLeftColor: '#10b981' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tableText: { fontWeight: '800', fontSize: 17, color: '#111827' },
  rightMeta: { alignItems: 'flex-end', gap: 4 },
  timeText: { fontSize: 11, fontWeight: '700' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  items: { gap: 6, marginBottom: 14 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBadge: { backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, minWidth: 32, alignItems: 'center' },
  qtyText: { fontWeight: '800', fontSize: 13, color: '#374151' },
  itemName: { fontSize: 15, fontWeight: '600', color: '#1e293b', flex: 1 },
  itemNote: { fontSize: 12, color: '#92400e', fontStyle: 'italic' },
  orderNote: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fef3c7', padding: 8, borderRadius: 8, marginTop: 6 },
  orderNoteText: { fontSize: 13, color: '#92400e', flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  btnAccept: { backgroundColor: '#0ea5e9' },
  btnPreparing: { backgroundColor: '#8b5cf6' },
  btnReady: { backgroundColor: '#10b981' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  readySection: { marginTop: 10 },
  readyHeader: { fontSize: 13, fontWeight: '800', color: '#6b7280', marginBottom: 10, paddingLeft: 4 },
});
