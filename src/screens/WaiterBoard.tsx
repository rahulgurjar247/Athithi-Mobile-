import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, RefreshControl, Vibration
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, getActiveHotelId, getAuthToken } from '../api';
import { showToast } from '../../App';
import ManualOrderModal from '../components/ManualOrderModal';
import { useAppTheme } from '../theme';

export default function WaiterBoard() {
  const { colors } = useAppTheme();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [manualOrderOpen, setManualOrderOpen] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const fetchOrders = async () => {
    try {
      const { data } = await api.get('/waiter/orders');
      setOrders(data || []);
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
      Vibration.vibrate([0, 250, 100, 250]);
      showToast(`🍽️ Table ${order?.tableId?.number ?? ''} order is READY!`, 'success');
      fetchOrders();
    });

    socket.on('waiter:billRequested', () => {
      Vibration.vibrate([0, 200, 100, 200]);
      showToast('🧾 A table requested the bill!', 'info');
    });

    socket.on('waiter:orderServed', (served: any) => {
      setOrders(prev => prev.filter(o => o._id !== served?._id));
    });

    socket.on('order:statusUpdated', () => {
      fetchOrders();
    });

    const interval = setInterval(fetchOrders, 20000);
    return () => {
      socket.disconnect();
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

  const settleWithMethod = async (sessionId: string, method: 'CASH' | 'UPI' | 'ONLINE') => {
    try {
      await api.post(`/waiter/sessions/${sessionId}/settle`, { method });
      showToast(`✅ Table settled (${method})!`, 'success');
      fetchOrders();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to settle table', 'error');
    }
  };

  const handleSettleBill = (sessionId: string) => {
    Alert.alert('Settle Table Session', 'Choose payment method to close this table:', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'UPI', onPress: () => settleWithMethod(sessionId, 'UPI') },
      { text: 'Online', onPress: () => settleWithMethod(sessionId, 'ONLINE') },
      { text: 'Cash', onPress: () => settleWithMethod(sessionId, 'CASH') },
    ]);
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
              <Text style={[styles.tableText, { color: colors.text }]}>Table {order.tableId?.number ?? '—'}</Text>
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
              <TouchableOpacity style={styles.btnSettle} onPress={() => handleSettleBill(order.sessionId)}>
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
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14 }
});
