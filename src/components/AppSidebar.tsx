import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api, setAuthToken, WEB_ORIGIN } from '../api';
import { showToast } from '../utils/toast';
import { APP_THEMES, ThemeId, useAppTheme } from '../theme';

export interface HotelSummary {
  _id: string;
  name: string;
  address?: string;
  phone?: string;
  gstin?: string;
  joinCode?: string;
  settings?: {
    gstEnabled?: boolean;
    taxRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    customerOrderingEnabled?: boolean;
    requireStaffConfirm?: boolean;
    upiId?: string;
  };
}

interface AppSidebarProps {
  visible: boolean;
  onClose: () => void;
  user: any;
  hotels: HotelSummary[];
  activeHotelId: string;
  onSelectHotel: (hotel: HotelSummary) => void;
  onHotelsUpdated: (hotels: HotelSummary[], selectHotel?: HotelSummary) => void;
  onUserUpdated: (user: any) => void;
  onLogout: () => void;
}

export default function AppSidebar({
  visible,
  onClose,
  user,
  hotels,
  activeHotelId,
  onSelectHotel,
  onHotelsUpdated,
  onUserUpdated,
  onLogout,
}: AppSidebarProps) {
  const { themeId, setThemeId, colors } = useAppTheme();
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  // Add Hotel state
  const [newName, setNewName] = useState('');
  const [newBicCode, setNewBicCode] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  // Join Hotel state
  const [joinCode, setJoinCode] = useState('');
  const [savingJoin, setSavingJoin] = useState(false);

  const isAdminOrOwner = ['HOTEL_OWNER', 'HOTEL_ADMIN'].includes(user?.role);

  useEffect(() => {
    if (visible && isAdminOrOwner) {
      api.get('/admin/hotels')
        .then(({ data }) => {
          if (Array.isArray(data) && data.length > 0) {
            onHotelsUpdated(data);
          }
        })
        .catch(() => {});
    }
  }, [visible]);

  const handleAddHotel = async () => {
    if (!newName.trim()) {
      showToast('Hotel name is required', 'error');
      return;
    }
    if (newBicCode.trim().length !== 6) {
      showToast('Enter 6-digit BIC code (Call +91 8107327289)', 'error');
      return;
    }
    setSavingAdd(true);
    try {
      const { data: created } = await api.post('/admin/hotels', {
        name: newName.trim(),
        bicCode: newBicCode.trim(),
        address: newAddress.trim() || 'Address not specified',
        phone: newPhone.trim(),
      });
      const updated = [...hotels, created];
      onHotelsUpdated(updated, created);
      setAddModalOpen(false);
      setNewName('');
      setNewBicCode('');
      setNewAddress('');
      setNewPhone('');
      onClose();
      showToast(`${created.name} created! 🎉`, 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to add hotel', 'error');
    } finally {
      setSavingAdd(false);
    }
  };

  const handleJoinHotel = async () => {
    if (joinCode.trim().length < 4) {
      showToast('Enter a valid Hotel Join Code', 'error');
      return;
    }
    setSavingJoin(true);
    try {
      const { data } = await api.post('/auth/join-hotel', {
        joinCode: joinCode.trim().toUpperCase(),
      });
      if (data.token) setAuthToken(data.token);
      if (data.user) onUserUpdated(data.user);
      if (data.joinedHotel) {
        onSelectHotel(data.joinedHotel);
      }
      setJoinModalOpen(false);
      setJoinCode('');
      onClose();
      showToast(`Joined ${data.joinedHotel?.name || 'hotel'}! 🎉`, 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Invalid join code', 'error');
    } finally {
      setSavingJoin(false);
    }
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <View style={[styles.drawer, { backgroundColor: colors.surface }]}>
            {/* Drawer Header */}
            <View style={[styles.drawerHeader, { borderBottomColor: colors.border }]}>
              <View style={styles.brandRow}>
                <View style={[styles.logoBox, { backgroundColor: colors.primary }]}>
                  <Text style={styles.logoText}>AF</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.appTitle, { color: colors.text }]}>AtithiFlow</Text>
                  <Text style={[styles.userSub, { color: colors.textMuted }]} numberOfLines={1}>
                    {user?.name} • {user?.role === 'HOTEL_OWNER' ? 'Owner' : user?.role}
                  </Text>
                </View>
                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                  <Feather name="x" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
              {/* Hotels List Section */}
              <View style={[styles.section, { borderBottomColor: colors.border }]}>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>YOUR HOTELS ({hotels.length})</Text>

                {hotels.map(hotel => {
                  const isActive = hotel._id === activeHotelId;
                  return (
                    <TouchableOpacity
                      key={hotel._id}
                      style={[styles.hotelItem, isActive && styles.hotelItemActive]}
                      onPress={() => {
                        onSelectHotel(hotel);
                        onClose();
                      }}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.hotelIcon, isActive && styles.hotelIconActive]}>
                        <Feather
                          name={isActive ? 'check' : 'home'}
                          size={15}
                          color={isActive ? '#fff' : '#64748b'}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.hotelName, isActive && styles.hotelNameActive]} numberOfLines={1}>
                          {hotel.name}
                        </Text>
                        {hotel.joinCode ? (
                          <Text style={styles.hotelCode}>Join Code: {hotel.joinCode}</Text>
                        ) : null}
                      </View>
                      {isActive && <Text style={styles.activePill}>ACTIVE</Text>}
                    </TouchableOpacity>
                  );
                })}

                {/* Action Buttons: Add Hotel + Join Hotel */}
                <View style={styles.actionPair}>
                  {isAdminOrOwner && (
                    <TouchableOpacity
                      style={styles.addHotelBtn}
                      onPress={() => setAddModalOpen(true)}
                      activeOpacity={0.85}
                    >
                      <Feather name="plus-circle" size={16} color="#fff" />
                      <Text style={styles.addHotelText}>Add Hotel</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.joinHotelBtn}
                    onPress={() => setJoinModalOpen(true)}
                    activeOpacity={0.85}
                  >
                    <Feather name="key" size={15} color="#0284c7" />
                    <Text style={styles.joinHotelText}>Join Hotel</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* App Theme Switcher */}
              <View style={[styles.section, { borderBottomColor: colors.border }]}>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>APP THEME</Text>
                <View style={styles.themeGrid}>
                  {(Object.keys(APP_THEMES) as ThemeId[]).map((id) => {
                    const t = APP_THEMES[id];
                    const active = themeId === id;
                    return (
                      <TouchableOpacity
                        key={id}
                        onPress={() => {
                          setThemeId(id);
                          showToast(`Theme switched to ${t.name}`, 'info');
                        }}
                        style={[
                          styles.themeBtn,
                          {
                            backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.themeSwatch, { backgroundColor: t.swatch }]} />
                        <Text
                          style={[
                            styles.themeName,
                            { color: active ? colors.primaryText : colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {t.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            {/* Drawer Footer: Privacy + Logout */}
            <View style={[styles.drawerFooter, { borderTopColor: colors.border, gap: 8 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14, paddingBottom: 4 }}>
                <TouchableOpacity onPress={() => Linking.openURL(`${WEB_ORIGIN}/privacy`).catch(() => {})}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>Privacy Policy</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => Linking.openURL(`${WEB_ORIGIN}/delete-account`).catch(() => {})}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#dc2626' }}>Delete Account</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={() => {
                  Alert.alert('Sign Out', 'Do you want to log out?', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Log Out',
                      style: 'destructive',
                      onPress: () => {
                        onClose();
                        onLogout();
                      },
                    },
                  ]);
                }}
              >
                <Feather name="log-out" size={16} color="#dc2626" />
                <Text style={styles.logoutText}>Log Out</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={styles.outsideArea} activeOpacity={1} onPress={onClose} />
        </View>
      </Modal>

      {/* Add New Hotel Modal */}
      <Modal visible={addModalOpen} transparent animationType="fade" onRequestClose={() => setAddModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Hotel</Text>
              <TouchableOpacity onPress={() => setAddModalOpen(false)}>
                <Feather name="x" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Hotel / Restaurant Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. The Comrade Cafe"
              value={newName}
              onChangeText={setNewName}
            />

            <Text style={styles.inputLabel}>6-Digit BIC Code *</Text>
            <TextInput
              style={[styles.input, styles.codeInput]}
              placeholder="BIC CODE"
              value={newBicCode}
              onChangeText={setNewBicCode}
              keyboardType="number-pad"
              maxLength={6}
            />
            <TouchableOpacity onPress={() => Linking.openURL('tel:+918107327289')}>
              <Text style={styles.bicHelpText}>
                Need a BIC code? Call / WhatsApp +91 8107327289
              </Text>
            </TouchableOpacity>

            <Text style={styles.inputLabel}>Address</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. MG Road, Jaipur"
              value={newAddress}
              onChangeText={setNewAddress}
            />

            <Text style={styles.inputLabel}>Phone (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 9876543210"
              value={newPhone}
              onChangeText={setNewPhone}
              keyboardType="phone-pad"
            />

            <TouchableOpacity
              style={[styles.primaryBtn, savingAdd && { opacity: 0.6 }]}
              onPress={handleAddHotel}
              disabled={savingAdd}
            >
              {savingAdd ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Create Hotel</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Join Hotel Modal */}
      <Modal visible={joinModalOpen} transparent animationType="fade" onRequestClose={() => setJoinModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Join Existing Hotel</Text>
              <TouchableOpacity onPress={() => setJoinModalOpen(false)}>
                <Feather name="x" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSub}>
              Enter the 6-character Hotel Join Code shared by the hotel owner/manager.
            </Text>

            <TextInput
              style={[styles.input, styles.codeInput]}
              placeholder="E.G. 05249D"
              value={joinCode}
              onChangeText={t => setJoinCode(t.toUpperCase())}
              autoCapitalize="characters"
              maxLength={8}
            />

            <TouchableOpacity
              style={[styles.primaryBtn, savingJoin && { opacity: 0.6 }]}
              onPress={handleJoinHotel}
              disabled={savingJoin}
            >
              {savingJoin ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Join Hotel</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  outsideArea: { flex: 1 },
  drawer: {
    width: '80%',
    maxWidth: 320,
    backgroundColor: '#fff',
    height: '100%',
    paddingTop: 48,
    justifyContent: 'space-between',
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
  },
  drawerHeader: {
    paddingHorizontal: 18,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#0ea5e9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  appTitle: { fontSize: 18, fontWeight: '900', color: '#000' },
  userSub: { fontSize: 12, color: '#64748b', fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 6 },
  scrollBody: { flex: 1 },
  section: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94a3b8',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  hotelItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 8,
  },
  hotelItemActive: {
    backgroundColor: '#f0fdf4',
    borderColor: '#86efac',
  },
  hotelIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hotelIconActive: {
    backgroundColor: '#16a34a',
  },
  hotelName: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  hotelNameActive: { color: '#15803d', fontWeight: '800' },
  hotelCode: { fontSize: 10, color: '#64748b', fontFamily: 'monospace', marginTop: 1 },
  activePill: {
    fontSize: 9,
    fontWeight: '900',
    color: '#15803d',
    backgroundColor: '#dcfce7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  actionPair: { flexDirection: 'row', gap: 8, marginTop: 6 },
  addHotelBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0f172a',
    paddingVertical: 10,
    borderRadius: 10,
  },
  addHotelText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  joinHotelBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#f0f9ff',
    borderWidth: 1,
    borderColor: '#bae6fd',
    paddingVertical: 10,
    borderRadius: 10,
  },
  joinHotelText: { color: '#0284c7', fontSize: 12, fontWeight: '800' },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeBtn: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  themeSwatch: { width: 14, height: 14, borderRadius: 7 },
  themeName: { fontSize: 12, fontWeight: '700', flex: 1 },
  drawerFooter: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingBottom: 28,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    paddingVertical: 11,
    borderRadius: 12,
  },
  logoutText: { color: '#dc2626', fontWeight: '800', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  modalSub: { fontSize: 13, color: '#64748b', marginBottom: 12 },
  inputLabel: { fontSize: 11, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: 4, marginTop: 8 },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: '#0f172a',
  },
  codeInput: {
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 4,
    marginVertical: 6,
  },
  primaryBtn: {
    backgroundColor: '#0ea5e9',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  bicHelpText: { fontSize: 11, color: '#0284c7', fontWeight: '700', marginTop: 2, marginBottom: 4 },
});
