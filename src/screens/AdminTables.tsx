import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { api } from '../api';
import QRCode from 'react-native-qrcode-svg';

export default function AdminTables() {
  const [tables, setTables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchTables = async () => {
    try {
      const { data } = await api.get('/admin/tables');
      setTables(data);
    } catch (e) {
      console.log(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTables();
  }, []);

  const getQRLink = (token: string, hotelId: string) => {
    // We use a dummy domain for mobile display, real domain would be the PWA domain
    return `https://app.hotel.com/h/${hotelId}/t/${token}`;
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#0ea5e9" /></View>;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Tables & QRs</Text>
        <TouchableOpacity style={styles.addBtn}><Text style={styles.addBtnText}>+ Add</Text></TouchableOpacity>
      </View>

      <ScrollView style={styles.list}>
        {tables.map(table => (
          <View key={table._id} style={styles.card}>
            <Text style={styles.tableTitle}>Table {table.number}</Text>
            <View style={styles.qrContainer}>
              <QRCode value={getQRLink(table.qrToken, table.hotelId)} size={120} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { flex: 1, backgroundColor: '#f3f4f6' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 15 },
  title: { fontSize: 22, fontWeight: 'bold' },
  addBtn: { backgroundColor: '#0ea5e9', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: 'bold' },
  list: { padding: 15 },
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 15, alignItems: 'center', borderWidth: 1, borderColor: '#e5e7eb' },
  tableTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 15, color: '#111827' },
  qrContainer: { padding: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#f3f4f6', borderRadius: 10 }
});
