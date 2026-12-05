import React, { useState, useEffect, useRef } from 'react';
import { StatusBar, StyleSheet, View, Text, TouchableOpacity, ScrollView, Alert, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Login from './src/screens/Login';
import Register from './src/screens/Register';
import Onboarding from './src/screens/Onboarding';
import KitchenBoard from './src/screens/KitchenBoard';
import WaiterBoard from './src/screens/WaiterBoard';
import AdminDashboard from './src/screens/AdminDashboard';
import AdminSettings from './src/screens/AdminSettings';
import AnalyticsView from './src/screens/AnalyticsView';
import OrdersManager from './src/screens/OrdersManager';
import ManageHub from './src/screens/ManageHub';
import { Feather } from '@expo/vector-icons';
import { api, setAuthToken, loadStoredToken, setActiveHotelId, getActiveHotelId } from './src/api';
import AppSidebar, { HotelSummary } from './src/components/AppSidebar';
import { ThemeProvider, useAppTheme } from './src/theme';

// ─── Global Toast ────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info';
let _showToast: ((msg: string, type?: ToastType) => void) | null = null;
export const showToast = (msg: string, type: ToastType = 'info') => {
  _showToast?.(msg, type);
};

function Toast() {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  const [type, setType] = useState<ToastType>('info');
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    _showToast = (msg, t = 'info') => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setMessage(msg);
      setType(t);
      setVisible(true);
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      timerRef.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setVisible(false));
      }, 3000);
    };
    return () => { _showToast = null; };
  }, [opacity]);

  if (!visible) return null;

  const bgColor = type === 'success' ? '#10b981' : type === 'error' ? '#ef4444' : '#0ea5e9';
  return (
    <Animated.View style={[toastStyles.container, { backgroundColor: bgColor, opacity }]}>
      <Feather name={type === 'success' ? 'check-circle' : type === 'error' ? 'alert-circle' : 'info'} size={16} color="#fff" />
      <Text style={toastStyles.text}>{message}</Text>
    </Animated.View>
  );
}

const toastStyles = StyleSheet.create({
  container: { position: 'absolute', top: 60, left: 16, right: 16, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 9999, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, elevation: 10 },
  text: { color: '#fff', fontWeight: '700', fontSize: 14, flex: 1 },
});
// ─────────────────────────────────────────────────────────────────

function AppContent() {
  const { colors, isDark } = useAppTheme();
  const [user, setUser] = useState<any>(null);
  const [hotels, setHotels] = useState<HotelSummary[]>([]);
  const [selectedHotel, setSelectedHotel] = useState<HotelSummary | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [adminTab, setAdminTab] = useState('dashboard');
  const [staffTab, setStaffTab] = useState<'kitchen' | 'floor'>('kitchen');
  const [authView, setAuthView] = useState<'login'|'register'>('login');
  const [booting, setBooting] = useState(true);

  // Auto-login: load stored token on app start
  useEffect(() => {
    const tryAutoLogin = async () => {
      try {
        const stored = await loadStoredToken();
        if (stored) {
          setAuthToken(stored);
          const { data } = await api.get('/auth/me');
          handleSetUser(data?.user || data);
        }
      } catch {
        // Token invalid/expired — stay on login screen
      } finally {
        setBooting(false);
      }
    };
    tryAutoLogin();
  }, []);

  const handleSetUser = (u: any) => {
    setUser(u);
    if (u) {
      const userHotels: HotelSummary[] = u.hotels || [];
      setHotels(userHotels);
      const hid = u.profiles?.[0]?.hotelId || u.hotelIds?.[0] || u.hotelId || userHotels[0]?._id;
      const matched = userHotels.find(h => h._id === hid) || userHotels[0] || null;
      setSelectedHotel(matched);
      if (hid) setActiveHotelId(hid);
    } else {
      setHotels([]);
      setSelectedHotel(null);
      setActiveHotelId('');
    }
  };

  const handleSelectHotel = (hotel: HotelSummary) => {
    setSelectedHotel(hotel);
    setActiveHotelId(hotel._id);
  };

  const handleHotelsUpdated = (nextHotels: HotelSummary[], newlySelected?: HotelSummary) => {
    setHotels(nextHotels);
    if (newlySelected) {
      setSelectedHotel(newlySelected);
      setActiveHotelId(newlySelected._id);
    } else if (!selectedHotel && nextHotels.length > 0) {
      setSelectedHotel(nextHotels[0]);
      setActiveHotelId(nextHotels[0]._id);
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }]}>
        <View style={[styles.brandLogoBox, { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
          <Text style={styles.brandLogoText}>AF</Text>
        </View>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 12 }}>AtithiFlow</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 4 }}>Loading...</Text>
      </SafeAreaView>
    );
  }

  const handleLogout = () => {
    setAuthToken('');
    handleSetUser(null);
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Toast />
        {authView === 'login' ? (
          <Login onLogin={handleSetUser} onNavigateRegister={() => setAuthView('register')} />
        ) : (
          <Register onRegister={handleSetUser} onNavigateLogin={() => setAuthView('login')} />
        )}
      </SafeAreaView>
    );
  }

  // ONBOARDING FLOW
  if (user.role === 'USER' || (!(user.hotels?.length) && !(user.hotelIds?.length))) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Toast />
        <Onboarding onComplete={handleSetUser} onLogout={handleLogout} />
      </SafeAreaView>
    );
  }

  const TabIcon = ({ name, icon, label }: { name: string, icon: any, label: string }) => {
    const isActive = adminTab === name;
    return (
      <TouchableOpacity 
        style={styles.tab} 
        onPress={() => setAdminTab(name)}
        activeOpacity={0.7}
      >
        <Feather name={icon} size={22} color={isActive ? colors.primary : colors.textMuted} />
        <Text style={[styles.tabText, { color: isActive ? colors.primary : colors.textMuted }]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const activeHotelId = selectedHotel?._id || getActiveHotelId() || user.profiles?.[0]?.hotelId || user.hotelIds?.[0] || user.hotelId;
  const displayHotelName = selectedHotel?.name || user.hotelName || user.hotels?.[0]?.name;

  const renderAdminView = () => (
    <View style={styles.adminView} key={activeHotelId}>
      <View style={styles.tabContent}>
        {adminTab === 'dashboard' && <AdminDashboard onNavigateTab={setAdminTab} />}
        {adminTab === 'orders' && <OrdersManager />}
        {adminTab === 'manage' && <ManageHub />}
        {adminTab === 'analytics' && <AnalyticsView />}
        {adminTab === 'settings' && (
          <AdminSettings 
            hotelId={activeHotelId} 
            hotel={selectedHotel}
            user={user} 
            onHotelUpdated={(updated) => {
              const nextHotels = hotels.map(h => h._id === updated._id ? { ...h, ...updated } : h);
              handleHotelsUpdated(nextHotels, { ...selectedHotel, ...updated });
            }}
            onLogout={handleLogout} 
          />
        )}
      </View>
      
      <View style={[styles.bottomNav, { backgroundColor: colors.navBg, borderTopColor: colors.border }]}>
        <TabIcon name="dashboard"  icon="home"        label="Home"     />
        <TabIcon name="orders"     icon="list"        label="Orders"   />
        <TabIcon name="manage"     icon="grid"        label="Manage"   />
        <TabIcon name="analytics"  icon="bar-chart-2" label="Reports"  />
        <TabIcon name="settings"   icon="settings"    label="Settings" />
      </View>
    </View>
  );

  const renderStaffView = () => (
    <View style={{ flex: 1 }}>
      <View style={[styles.staffToggleBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity 
          style={[styles.staffToggleBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }, staffTab === 'kitchen' && { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
          onPress={() => setStaffTab('kitchen')}
        >
          <Feather name="coffee" size={16} color={staffTab === 'kitchen' ? colors.primary : colors.textMuted} />
          <Text style={[styles.staffToggleText, { color: staffTab === 'kitchen' ? colors.primaryText : colors.textMuted }]}>Kitchen (Cook)</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.staffToggleBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }, staffTab === 'floor' && styles.staffToggleBtnActive]}
          onPress={() => setStaffTab('floor')}
        >
          <Feather name="check-circle" size={16} color={staffTab === 'floor' ? '#10b981' : colors.textMuted} />
          <Text style={[styles.staffToggleText, { color: staffTab === 'floor' ? '#047857' : colors.textMuted }]}>Floor (Serve)</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }} key={activeHotelId}>
        {staffTab === 'kitchen' ? <KitchenBoard /> : <WaiterBoard />}
      </View>
    </View>
  );

  return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Toast />

      <AppSidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        user={user}
        hotels={hotels}
        activeHotelId={activeHotelId}
        onSelectHotel={handleSelectHotel}
        onHotelsUpdated={handleHotelsUpdated}
        onUserUpdated={handleSetUser}
        onLogout={handleLogout}
      />
      
      {/* Modern Top Navbar */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.brandRow}>
          <TouchableOpacity onPress={() => setSidebarOpen(true)} style={[styles.menuBtn, { backgroundColor: colors.surfaceAlt }]} activeOpacity={0.7}>
            <Feather name="menu" size={21} color={colors.text} />
          </TouchableOpacity>
          <View style={[styles.brandLogoBox, { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
            <Text style={styles.brandLogoText}>AF</Text>
          </View>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setSidebarOpen(true)} activeOpacity={0.7}>
            {displayHotelName ? (
              <>
                <View style={styles.hotelTitleRow}>
                  <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
                    {displayHotelName}
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.text} />
                </View>
                <Text style={[styles.appSubtitle, { color: colors.textMuted }]}>AtithiFlow</Text>
              </>
            ) : (
              <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>AtithiFlow</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.userActionRow}>
          <View style={styles.userBadge}>
            <Text style={[styles.userNameText, { color: colors.text }]} numberOfLines={1}>
              {user.name?.split(' ')[0] || 'User'}
            </Text>
            <Text style={[styles.userRoleTag, { color: colors.primary }]}>
              {user.role === 'HOTEL_OWNER' ? 'Owner' : user.role === 'HOTEL_ADMIN' ? 'Manager' : 'Staff'}
            </Text>
          </View>
          
          {!['HOTEL_ADMIN', 'HOTEL_OWNER'].includes(user.role) && (
            <TouchableOpacity 
              onPress={() => {
                Alert.alert('Sign Out', 'Do you want to log out of this account?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Log Out', style: 'destructive', onPress: handleLogout }
                ]);
              }} 
              style={styles.logoutBtn}
              activeOpacity={0.7}
            >
              <Feather name="log-out" size={17} color="#ef4444" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {user.role === 'KITCHEN' && <KitchenBoard key={activeHotelId} />}
      {user.role === 'WAITER' && <WaiterBoard key={activeHotelId} />}
      {user.role === 'STAFF' && renderStaffView()}
      {(user.role === 'HOTEL_ADMIN' || user.role === 'HOTEL_OWNER') && renderAdminView()}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f9fafb' },
  header: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingHorizontal: 16, 
    paddingVertical: 12, 
    backgroundColor: '#fff', 
    borderBottomWidth: 1, 
    borderBottomColor: '#f1f5f9',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 2
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 10 },
  menuBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  brandLogoBox: { 
    width: 38, 
    height: 38, 
    borderRadius: 12, 
    backgroundColor: '#0ea5e9', 
    justifyContent: 'center', 
    alignItems: 'center',
    shadowColor: '#0ea5e9',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 2
  },
  brandLogoText: { color: '#ffffff', fontWeight: '900', fontSize: 16 },
  hotelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#0f172a', letterSpacing: -0.3, flexShrink: 1 },
  appSubtitle: { color: '#64748b', fontSize: 11, fontWeight: '700', marginTop: 1 },
  userActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  userBadge: { alignItems: 'flex-end' },
  userNameText: { fontSize: 13, fontWeight: '700', color: '#1e293b', maxWidth: 85 },
  userRoleTag: { fontSize: 10, color: '#0ea5e9', fontWeight: '800', textTransform: 'uppercase' },
  logoutBtn: { width: 34, height: 34, backgroundColor: '#fef2f2', borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#fee2e2' },
  adminView: { flex: 1 },
  bottomNav: { 
    flexDirection: 'row', 
    backgroundColor: '#fff', 
    borderTopWidth: 1, 
    borderTopColor: '#f1f5f9',
    paddingBottom: 20,
    paddingTop: 8,
    justifyContent: 'space-around'
  },
  tab: { alignItems: 'center', justifyContent: 'center', flex: 1, gap: 3 },
  tabText: { color: '#9ca3af', fontSize: 11, fontWeight: '600' },
  activeTabText: { color: '#0ea5e9' },
  tabContent: { flex: 1 },
  staffToggleBar: {
    flexDirection: 'row',
    padding: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 10
  },
  staffToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  staffToggleBtnActive: {
    backgroundColor: '#f0f9ff',
    borderColor: '#bae6fd'
  },
  staffToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748b'
  },
  staffToggleTextActive: {
    color: '#0284c7'
  }
});
