import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView, 
  ActivityIndicator, 
  Alert, 
  Modal, 
  TextInput 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api } from '../api';
import RestaurantQR from './RestaurantQR';
import { APP_THEMES, ThemeId, useAppTheme } from '../theme';
import { showToast } from '../utils/toast';

interface AdminSettingsProps {
  hotelId: string;
  hotel?: any;
  user: any;
  onHotelUpdated?: (updatedHotel: any) => void;
  onLogout?: () => void;
}

export default function AdminSettings({ hotelId, hotel, user, onHotelUpdated, onLogout }: AdminSettingsProps) {
  const { themeId, setThemeId, colors } = useAppTheme();
  const [staffList, setStaffList] = useState<any[]>([]);
  const [limitsData, setLimitsData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  // Modals
  const [showQRModal, setShowQRModal] = useState(false);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [showEditHotelModal, setShowEditHotelModal] = useState(false);

  // Edit Hotel Form
  const [editName, setEditName] = useState(hotel?.name || '');
  const [editAddress, setEditAddress] = useState(hotel?.address || '');
  const [editPhone, setEditPhone] = useState(hotel?.phone || '');
  const [editGstin, setEditGstin] = useState(hotel?.gstin || '');
  const [editUpiId, setEditUpiId] = useState(hotel?.settings?.upiId || '');
  const [editCgst, setEditCgst] = useState(String(hotel?.settings?.cgstRate ?? 2.5));
  const [editSgst, setEditSgst] = useState(String(hotel?.settings?.sgstRate ?? 2.5));
  const [savingHotel, setSavingHotel] = useState(false);
  
  // Add Staff Form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'STAFF' | 'HOTEL_ADMIN'>('STAFF');
  const [savingStaff, setSavingStaff] = useState(false);

  const fetchData = async () => {
    try {
      const [staffRes, limitsRes] = await Promise.all([
        api.get('/admin/staff'),
        api.get('/admin/limits')
      ]);
      setStaffList(staffRes.data || []);
      setLimitsData(limitsRes.data || null);
    } catch (err: any) {
      console.log('Error fetching settings data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openEditHotel = () => {
    setEditName(hotel?.name || '');
    setEditAddress(hotel?.address || '');
    setEditPhone(hotel?.phone || '');
    setEditGstin(hotel?.gstin || '');
    setEditUpiId(hotel?.settings?.upiId || '');
    setEditCgst(String(hotel?.settings?.cgstRate ?? 2.5));
    setEditSgst(String(hotel?.settings?.sgstRate ?? 2.5));
    setShowEditHotelModal(true);
  };

  const handleSaveHotelSettings = async () => {
    if (!editName.trim()) {
      Alert.alert('Error', 'Hotel name is required');
      return;
    }
    setSavingHotel(true);
    try {
      const { data } = await api.patch('/admin/hotel/settings', {
        name: editName.trim(),
        address: editAddress.trim() || 'Address not specified',
        phone: editPhone.trim(),
        gstin: editGstin.trim().toUpperCase(),
        upiId: editUpiId.trim(),
        cgstRate: Number(editCgst) || 0,
        sgstRate: Number(editSgst) || 0,
      });
      onHotelUpdated?.(data);
      setShowEditHotelModal(false);
      showToast('Hotel settings saved!', 'success');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update hotel settings');
    } finally {
      setSavingHotel(false);
    }
  };

  const handleCreateStaff = async () => {
    if (!staffName.trim() || !staffEmail.trim() || !staffPassword.trim()) {
      Alert.alert('Error', 'Please fill name, email, and password.');
      return;
    }
    setSavingStaff(true);
    try {
      await api.post('/admin/staff', {
        name: staffName.trim(),
        email: staffEmail.toLowerCase().trim(),
        password: staffPassword.trim(),
        role: staffRole
      });
      setShowAddStaffModal(false);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      fetchData();
      Alert.alert('Success', 'Staff member added successfully!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to add staff member');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleRole = async (userId: string, currentRole: string) => {
    const nextRole = currentRole === 'STAFF' ? 'HOTEL_ADMIN' : 'STAFF';
    try {
      await api.patch(`/admin/staff/${userId}/role`, { role: nextRole });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update role');
    }
  };

  const handleToggleStatus = async (userId: string, currentStatus: boolean) => {
    try {
      await api.patch(`/admin/staff/${userId}/role`, { isActive: !currentStatus });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', 'Failed to update status');
    }
  };

  const handleDeleteStaff = (userId: string, name: string) => {
    Alert.alert(
      'Remove Staff',
      `Remove ${name} from your team?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Remove', 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/admin/staff/${userId}`);
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', 'Failed to remove member');
            }
          }
        }
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0ea5e9" />
      </View>
    );
  }

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
      {/* Plan & Usage Summary Card */}
      <View style={[styles.planCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.planHeader}>
          <View>
            <Text style={[styles.planBadge, { color: colors.primary }]}>{limitsData?.plan || 'STANDARD'} RESTAURANT</Text>
            <Text style={[styles.hotelTitle, { color: colors.text }]}>
              {hotel?.name || user?.hotelName || user?.hotels?.[0]?.name || `${user?.name}'s Hotel`}
            </Text>
            {hotel?.joinCode ? (
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#0284c7', marginTop: 3 }}>
                Hotel Join Code: {hotel.joinCode}
              </Text>
            ) : null}
          </View>
          <View style={styles.verifiedIcon}>
            <Feather name="shield" size={18} color="#0ea5e9" />
          </View>
        </View>

        <View style={styles.limitsRow}>
          <View style={styles.limitItem}>
            <Text style={styles.limitVal}>{limitsData?.usage?.tables || 0}</Text>
            <Text style={styles.limitLabel}>Tables</Text>
          </View>

          <View style={styles.limitItem}>
            <Text style={styles.limitVal}>{limitsData?.usage?.menuItems || 0}</Text>
            <Text style={styles.limitLabel}>Dishes</Text>
          </View>

          <View style={styles.limitItem}>
            <Text style={styles.limitVal}>{staffList.length}</Text>
            <Text style={styles.limitLabel}>Team Staff</Text>
          </View>
        </View>
      </View>

      {/* Quick Setup Tools Section */}
      <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionHeader, { color: colors.text }]}>Hotel & Setup Tools</Text>

        <TouchableOpacity
          style={styles.menuRow}
          onPress={openEditHotel}
          activeOpacity={0.7}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Feather name="edit-3" size={18} color={colors.primary} />
          </View>
          <View style={styles.menuRowText}>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Edit Hotel Details & GST</Text>
            <Text style={[styles.menuRowSub, { color: colors.textMuted }]}>Update name, address, phone & tax rates</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        {/* QR Code Stand Generator Button */}
        <TouchableOpacity 
          style={styles.menuRow}
          onPress={() => setShowQRModal(true)}
          activeOpacity={0.7}
        >
          <View style={[styles.iconBox, { backgroundColor: '#f0fdf4' }]}>
            <Feather name="grid" size={18} color="#16a34a" />
          </View>
          <View style={styles.menuRowText}>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Table QR Stand Generator</Text>
            <Text style={[styles.menuRowSub, { color: colors.textMuted }]}>Print & place QR cards on tables</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Theme Selector Section */}
      <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionHeader, { color: colors.text }]}>App Theme</Text>
        <Text style={[styles.sectionSubText, { color: colors.textMuted }]}>Customize look & feel across mobile screens</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {(Object.keys(APP_THEMES) as ThemeId[]).map((id) => {
            const t = APP_THEMES[id];
            const active = themeId === id;
            return (
              <TouchableOpacity
                key={id}
                onPress={() => setThemeId(id)}
                style={{
                  width: '48%',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                  borderColor: active ? colors.primary : colors.border,
                }}
                activeOpacity={0.8}
              >
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: t.swatch }} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: active ? colors.primaryText : colors.text }}>
                  {t.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Staff & Role Management Section */}
      <View style={styles.section}>
        <View style={styles.sectionTitleRow}>
          <View>
            <Text style={styles.sectionHeader}>Team & Roles ({staffList.length})</Text>
            <Text style={styles.sectionSubText}>Assign manager and floor staff permissions</Text>
          </View>
          <TouchableOpacity 
            style={styles.addStaffBtn}
            onPress={() => setShowAddStaffModal(true)}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={14} color="#fff" />
            <Text style={styles.addStaffBtnText}>Add Staff</Text>
          </TouchableOpacity>
        </View>

        {staffList.map((member: any) => {
          const isOwner = member.role === 'HOTEL_OWNER';
          return (
            <View key={member.mappingId || member._id} style={styles.staffCard}>
              <View style={styles.staffHeader}>
                <View style={styles.staffInfo}>
                  <Text style={styles.staffName}>{member.name}</Text>
                  <Text style={styles.staffEmail}>{member.email}</Text>
                </View>

                {isOwner ? (
                  <View style={[styles.roleBadge, { backgroundColor: '#fef3c7' }]}>
                    <Text style={[styles.roleText, { color: '#b45309' }]}>👑 OWNER</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => handleToggleRole(member._id, member.role)}
                    style={[
                      styles.roleBadge, 
                      { backgroundColor: member.role === 'HOTEL_ADMIN' ? '#f3e8ff' : '#ecfdf5' }
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text style={[
                      styles.roleText, 
                      { color: member.role === 'HOTEL_ADMIN' ? '#7e22ce' : '#047857' }
                    ]}>
                      {member.role === 'HOTEL_ADMIN' ? 'MANAGER ✎' : 'STAFF ✎'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {!isOwner && (
                <View style={styles.staffActions}>
                  <TouchableOpacity 
                    onPress={() => handleToggleStatus(member._id, member.isActive)}
                    style={[styles.statusToggle, { backgroundColor: member.isActive ? '#ecfdf5' : '#f3f4f6' }]}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.statusToggleText, { color: member.isActive ? '#047857' : '#9ca3af' }]}>
                      {member.isActive ? '● Active' : '○ Inactive'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    onPress={() => handleDeleteStaff(member._id, member.name)}
                    style={styles.deleteStaffBtn}
                    activeOpacity={0.7}
                  >
                    <Feather name="trash-2" size={14} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Account & Sign Out Section */}
      {onLogout && (
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Account</Text>
          <Text style={styles.accountEmail}>{user?.email}</Text>
          <TouchableOpacity
            onPress={() => {
              Alert.alert('Sign Out', 'Do you want to log out of this account?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Log Out', style: 'destructive', onPress: onLogout },
              ]);
            }}
            style={styles.signOutBtn}
            activeOpacity={0.8}
          >
            <Feather name="log-out" size={16} color="#dc2626" />
            <Text style={styles.signOutBtnText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Edit Hotel Modal */}
      <Modal visible={showEditHotelModal} transparent animationType="fade" onRequestClose={() => setShowEditHotelModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.addModalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.addModalHeader}>
              <Text style={[styles.addModalTitle, { color: colors.text }]}>Edit Hotel Details</Text>
              <TouchableOpacity onPress={() => setShowEditHotelModal(false)}>
                <Feather name="x" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <TextInput
              placeholder="Hotel Name *"
              placeholderTextColor={colors.textMuted}
              value={editName}
              onChangeText={setEditName}
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
            />
            <TextInput
              placeholder="Address"
              placeholderTextColor={colors.textMuted}
              value={editAddress}
              onChangeText={setEditAddress}
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
            />
            <TextInput
              placeholder="Phone"
              placeholderTextColor={colors.textMuted}
              value={editPhone}
              onChangeText={setEditPhone}
              keyboardType="phone-pad"
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
            />
            <TextInput
              placeholder="GSTIN (Optional)"
              placeholderTextColor={colors.textMuted}
              value={editGstin}
              onChangeText={setEditGstin}
              autoCapitalize="characters"
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
            />
            <TextInput
              placeholder="Hotel UPI ID (e.g. hotel@okicici for QR)"
              placeholderTextColor={colors.textMuted}
              value={editUpiId}
              onChangeText={setEditUpiId}
              autoCapitalize="none"
              style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TextInput
                placeholder="CGST %"
                placeholderTextColor={colors.textMuted}
                value={editCgst}
                onChangeText={setEditCgst}
                keyboardType="numeric"
                style={[styles.input, { flex: 1, backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
              />
              <TextInput
                placeholder="SGST %"
                placeholderTextColor={colors.textMuted}
                value={editSgst}
                onChangeText={setEditSgst}
                keyboardType="numeric"
                style={[styles.input, { flex: 1, backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
              />
            </View>

            <TouchableOpacity
              onPress={handleSaveHotelSettings}
              disabled={savingHotel}
              style={[styles.submitBtn, { backgroundColor: colors.primary, opacity: savingHotel ? 0.6 : 1 }]}
            >
              {savingHotel ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.submitBtnText}>Save Settings</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* QR Code Standee Modal */}
      <Modal visible={showQRModal} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#f9fafb' }}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Table QR Stand Generator</Text>
            <TouchableOpacity onPress={() => setShowQRModal(false)} style={styles.closeBtn}>
              <Feather name="x" size={20} color="#111827" />
            </TouchableOpacity>
          </View>
          <RestaurantQR hotelId={hotelId} />
        </View>
      </Modal>

      {/* Add Staff Modal */}
      <Modal visible={showAddStaffModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.addModalCard}>
            <View style={styles.addModalHeader}>
              <Text style={styles.addModalTitle}>Add Team Member</Text>
              <TouchableOpacity onPress={() => setShowAddStaffModal(false)}>
                <Feather name="x" size={20} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <TextInput
              placeholder="Full Name (e.g., Amit Kumar)"
              value={staffName}
              onChangeText={setStaffName}
              style={styles.input}
            />

            <TextInput
              placeholder="Email (Login Username)"
              value={staffEmail}
              onChangeText={setStaffEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />

            <TextInput
              placeholder="Password (Min 6 chars)"
              value={staffPassword}
              onChangeText={setStaffPassword}
              secureTextEntry
              style={styles.input}
            />

            <Text style={styles.rolePickerLabel}>Select Role:</Text>
            <View style={styles.rolePickerRow}>
              <TouchableOpacity
                onPress={() => setStaffRole('STAFF')}
                style={[styles.roleSelectBtn, staffRole === 'STAFF' && styles.roleSelectBtnActive]}
                activeOpacity={0.7}
              >
                <Text style={[styles.roleSelectText, staffRole === 'STAFF' && styles.roleSelectTextActive]}>
                  Floor Staff
                </Text>
                <Text style={styles.roleSelectSub}>Kitchen + Waiter</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setStaffRole('HOTEL_ADMIN')}
                style={[styles.roleSelectBtn, staffRole === 'HOTEL_ADMIN' && styles.roleSelectBtnActive]}
                activeOpacity={0.7}
              >
                <Text style={[styles.roleSelectText, staffRole === 'HOTEL_ADMIN' && styles.roleSelectTextActive]}>
                  Manager
                </Text>
                <Text style={styles.roleSelectSub}>Menu & Tables</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleCreateStaff}
              disabled={savingStaff}
              style={styles.submitBtn}
              activeOpacity={0.8}
            >
              {savingStaff ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>Add Member</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9fafb' },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Plan Card
  planCard: { backgroundColor: '#ffffff', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#f1f5f9', marginBottom: 16 },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  planBadge: { fontSize: 10, fontWeight: '800', color: '#0ea5e9', letterSpacing: 0.5, marginBottom: 2 },
  hotelTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  verifiedIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#f0f9ff', justifyContent: 'center', alignItems: 'center' },
  limitsRow: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  limitItem: { alignItems: 'center' },
  limitVal: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  limitLabel: { fontSize: 11, color: '#64748b', marginTop: 2, fontWeight: '500' },

  // Section
  section: { backgroundColor: '#ffffff', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#f1f5f9', marginBottom: 16 },
  sectionHeader: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  sectionSubText: { fontSize: 11, color: '#64748b', marginTop: 1 },
  sectionTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  addStaffBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0ea5e9', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  addStaffBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },

  // Row Menu Item
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, marginTop: 8 },
  iconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  menuRowText: { flex: 1 },
  menuRowTitle: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  menuRowSub: { fontSize: 11, color: '#64748b' },

  // Staff Card
  staffCard: { backgroundColor: '#f8fafc', borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  staffHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  staffInfo: { flex: 1 },
  staffName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  staffEmail: { fontSize: 11, color: '#64748b', marginTop: 1 },
  roleBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  roleText: { fontSize: 10, fontWeight: '800' },
  staffActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  statusToggle: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusToggleText: { fontSize: 11, fontWeight: '600' },
  deleteStaffBtn: { padding: 4 },

  // Modals
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  closeBtn: { padding: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  addModalCard: { width: '100%', backgroundColor: '#fff', borderRadius: 20, padding: 20 },
  addModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  addModalTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, marginBottom: 10, color: '#0f172a' },
  rolePickerLabel: { fontSize: 12, fontWeight: '700', color: '#64748b', marginBottom: 6 },
  rolePickerRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  roleSelectBtn: { flex: 1, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  roleSelectBtnActive: { borderColor: '#0ea5e9', backgroundColor: '#f0f9ff' },
  roleSelectText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  roleSelectTextActive: { color: '#0ea5e9' },
  roleSelectSub: { fontSize: 10, color: '#94a3b8', marginTop: 2 },
  submitBtn: { backgroundColor: '#0ea5e9', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  submitBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  accountEmail: { fontSize: 12, color: '#64748b', marginTop: 4, marginBottom: 12 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 12,
    paddingVertical: 12,
  },
  signOutBtnText: { color: '#dc2626', fontSize: 14, fontWeight: '800' },
});
