import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Feather } from '@expo/vector-icons';
import { HOST_IP } from '../api';
import { useAppTheme } from '../theme';

export default function RestaurantQR({ hotelId }: { hotelId: string }) {
  const { colors } = useAppTheme();
  // Using laptop's local IP for testing so phone can scan it
  const qrUrl = `http://${HOST_IP}:5173/m/${hotelId}`;

  const onShare = async () => {
    try {
      await Share.share({
        message: `Check out our digital menu and order from your table: ${qrUrl}`,
      });
    } catch (error) {
      console.log('Error sharing', error);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Restaurant QR Code</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Print this QR code and place it on your tables.</Text>
      </View>

      <View style={styles.qrContainer}>
        <QRCode
          value={qrUrl}
          size={250}
          color="black"
          backgroundColor="white"
        />
        <Text style={styles.urlText}>{qrUrl}</Text>
      </View>

      <TouchableOpacity style={[styles.shareButton, { backgroundColor: colors.primary }]} onPress={onShare}>
        <Feather name="share" size={20} color="#fff" />
        <Text style={styles.shareText}>Share QR Link</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9fafb', padding: 20, alignItems: 'center' },
  header: { alignItems: 'center', marginBottom: 40, marginTop: 20 },
  title: { fontSize: 24, fontWeight: '800', color: '#111827', marginBottom: 8 },
  subtitle: { fontSize: 15, color: '#6b7280', textAlign: 'center', paddingHorizontal: 20 },
  qrContainer: { 
    backgroundColor: '#fff', 
    padding: 30, 
    borderRadius: 24, 
    borderWidth: 1,
    borderColor: '#e5e7eb',
    alignItems: 'center',
    marginBottom: 40
  },
  urlText: { marginTop: 20, color: '#6b7280', fontSize: 14, fontWeight: '500' },
  shareButton: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: '#111827', 
    paddingVertical: 16, 
    paddingHorizontal: 30, 
    borderRadius: 100,
    gap: 10,
  },
  shareText: { color: '#fff', fontWeight: 'bold', fontSize: 16 }
});
