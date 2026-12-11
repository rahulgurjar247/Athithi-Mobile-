import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import { api, setAuthToken } from '../api';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';

export default function Onboarding({
  onComplete,
  onLogout,
}: {
  onComplete: (user: any) => void;
  onLogout?: () => void;
}) {
  const { colors } = useAppTheme();
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [hotelName, setHotelName] = useState('');
  const [bicCode, setBicCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!hotelName.trim() || bicCode.trim().length !== 6) {
      showToast('Enter hotel name and 6-digit BIC code', 'error');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/onboard-hotel', {
        hotelName: hotelName.trim(),
        bicCode: bicCode.trim(),
      });
      setAuthToken(data.token);
      showToast('Hotel activated! 🎉', 'success');
      onComplete(data.user);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to create hotel', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (joinCode.trim().length < 4) {
      showToast('Enter a valid Hotel Join Code', 'error');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/join-hotel', {
        joinCode: joinCode.trim().toUpperCase(),
      });
      setAuthToken(data.token);
      showToast(`Joined ${data.joinedHotel?.name || 'hotel'}! 🎉`, 'success');
      onComplete(data.user);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Invalid Hotel Join Code', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[styles.title, { color: colors.text }]}>Activate AtithiFlow</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        Create your own restaurant with a BIC code or join an existing hotel using its Join Code.
      </Text>

      <View style={styles.tabContainer}>
        <TouchableOpacity style={[styles.tab, tab === 'create' && styles.activeTab]} onPress={() => setTab('create')}>
          <Text style={[styles.tabText, tab === 'create' && styles.activeTabText]}>Create Hotel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'join' && styles.activeTab]} onPress={() => setTab('join')}>
          <Text style={[styles.tabText, tab === 'join' && styles.activeTabText]}>Join Hotel</Text>
        </TouchableOpacity>
      </View>

      {tab === 'create' ? (
        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Setup Your Restaurant</Text>
          <Text style={styles.cardDesc}>Enter your restaurant name and 6-digit BIC code.</Text>

          <TextInput
            style={styles.input}
            placeholder="Hotel / Restaurant Name"
            value={hotelName}
            onChangeText={setHotelName}
          />
          <TextInput
            style={[styles.input, styles.bicInput]}
            placeholder="BIC CODE"
            value={bicCode}
            keyboardType="number-pad"
            maxLength={6}
            onChangeText={setBicCode}
          />

          <TouchableOpacity
            style={[styles.button, (loading || bicCode.length < 6) && { opacity: 0.6 }]}
            onPress={handleCreate}
            disabled={loading || bicCode.length < 6}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Activate Restaurant</Text>}
          </TouchableOpacity>

          <View style={styles.supportBox}>
            <Text style={styles.supportTitle}>Don&apos;t have a BIC Code yet?</Text>
            <Text style={styles.supportDesc}>Contact support to get your restaurant activation BIC number:</Text>
            <View style={styles.supportActions}>
              <TouchableOpacity
                style={styles.supportBtn}
                onPress={() => Linking.openURL('tel:+918107327289')}
              >
                <Text style={styles.supportBtnText}>Call +91 8107327289</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.supportBtn, styles.whatsappBtn]}
                onPress={() =>
                  Linking.openURL(
                    'https://wa.me/918107327289?text=' +
                      encodeURIComponent(
                        `Hi! I want a BIC activation code for AtithiFlow${hotelName.trim() ? ` (${hotelName.trim()})` : ''}.`
                      )
                  )
                }
              >
                <Text style={styles.supportBtnText}>WhatsApp</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Join an Existing Hotel</Text>
          <Text style={styles.cardDesc}>Ask the hotel owner for their 6-character Hotel Join Code.</Text>

          <TextInput
            style={[styles.input, styles.bicInput]}
            placeholder="JOIN CODE"
            value={joinCode}
            autoCapitalize="characters"
            maxLength={8}
            onChangeText={t => setJoinCode(t.toUpperCase())}
          />

          <TouchableOpacity
            style={[styles.button, (loading || joinCode.length < 4) && { opacity: 0.6 }]}
            onPress={handleJoin}
            disabled={loading || joinCode.length < 4}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Join Hotel</Text>}
          </TouchableOpacity>
        </View>
      )}

      {onLogout && (
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out / Switch Account</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 25, backgroundColor: '#f9fafb', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '900', color: '#111827', marginBottom: 6, letterSpacing: -0.5 },
  subtitle: { fontSize: 15, color: '#6b7280', marginBottom: 22, lineHeight: 22 },
  tabContainer: { flexDirection: 'row', marginBottom: 20, backgroundColor: '#e5e7eb', borderRadius: 10, padding: 4 },
  tab: { flex: 1, paddingVertical: 11, alignItems: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb' },
  tabText: { color: '#6b7280', fontWeight: 'bold' },
  activeTabText: { color: '#111827' },
  formCard: { backgroundColor: '#fff', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#e5e7eb' },
  cardTitle: { fontSize: 19, fontWeight: 'bold', marginBottom: 5, color: '#111827' },
  cardDesc: { color: '#6b7280', marginBottom: 18, fontSize: 13 },
  input: { backgroundColor: '#f9fafb', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', fontSize: 15, marginBottom: 14 },
  bicInput: { borderColor: '#111827', borderWidth: 2, fontSize: 20, textAlign: 'center', letterSpacing: 6, fontWeight: 'bold' },
  button: { backgroundColor: '#111827', padding: 17, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  supportBox: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    alignItems: 'center',
  },
  supportTitle: { fontSize: 13, fontWeight: '700', color: '#111827', marginBottom: 3 },
  supportDesc: { fontSize: 12, color: '#6b7280', textAlign: 'center', marginBottom: 10 },
  supportActions: { flexDirection: 'row', gap: 10 },
  supportBtn: {
    backgroundColor: '#1f2937',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  whatsappBtn: { backgroundColor: '#15803d' },
  supportBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  logoutBtn: { marginTop: 22, alignItems: 'center' },
  logoutText: { color: '#ef4444', fontWeight: '700', fontSize: 14 },
});
