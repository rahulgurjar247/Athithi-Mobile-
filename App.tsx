import React, { useState, useEffect } from 'react';
import { StatusBar, StyleSheet, View, Text, TouchableOpacity, Alert, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Login from './src/screens/Login';
import Register from './src/screens/Register';
import Onboarding from './src/screens/Onboarding';
import KitchenBoard from './src/screens/KitchenBoard';
import WaiterBoard from './src/screens/WaiterBoard';
import TableView from './src/screens/TableView';
import BillsView from './src/screens/BillsView';
import AdminDashboard from './src/screens/AdminDashboard';
import AdminSettings from './src/screens/AdminSettings';
import AnalyticsView from './src/screens/AnalyticsView';
import OrdersManager from './src/screens/OrdersManager';
import ManageHub from './src/screens/ManageHub';
import { Feather } from '@expo/vector-icons';
import { api, API_ORIGIN, setAuthToken, loadStoredToken, setActiveHotelId, getActiveHotelId, getAuthToken } from './src/api';
import { io } from 'socket.io-client';
import { playAlertSound } from './src/utils/alertSound';
import { Toast, showToast } from './src/utils/toast';
import AppSidebar, { HotelSummary } from './src/components/AppSidebar';
import { ThemeProvider, useAppTheme } from './src/theme';
import { initMobileSentry, setSentryUser, captureMobileException, wrapWithSentry } from './src/utils/sentry';

initMobileSentry();

class MobileErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }
  componentDidCatch(error: Error) {
    captureMobileException(error, { source: 'MobileErrorBoundary' });
  }
  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#f8fafc' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 8 }}>Something went wrong</Text>
          <Text style={{ fontSize: 13, color: '#64748b', textAlign: 'center', marginBottom: 16 }}>{this.state.message}</Text>
          <TouchableOpacity
            onPress={() => this.setState({ hasError: false, message: '' })}
            style={{ backgroundColor: '#0ea5e9', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
          >
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Reload Screen</Text>
          </TouchableOpacity>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const { colors, isDark } = useAppTheme();
  const [user, setUser] = useState<any>(null);
  const [hotels, setHotels] = useState<HotelSummary[]>([]);
  const [selectedHotel, setSelectedHotel] = useState<HotelSummary | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [adminTab, setAdminTab] = useState('dashboard');
  const [staffTab, setStaffTab] = useState<'kitchen' | 'floor' | 'tables' | 'bills'>('kitchen');
  const [authView, setAuthView] = useState<'login'|'register'>('login');
  const [booting, setBooting] = useState(true);
  const [billAlerts, setBillAlerts] = useState<{ sessionId: string; tableNumber: string; total?: number }[]>([]);

  const activeHotelIdForEffects =
    selectedHotel?._id || getActiveHotelId() || user?.profiles?.[0]?.hotelId || user?.hotelIds?.[0] || user?.hotelId;

  // Global real-time alert listener across all tabs/screens (sound + vibration + banner + badge)
  useEffect(() => {
    if (!user || !activeHotelIdForEffects || user.role === 'USER' || user.role === 'SUPER_ADMIN') {
      setBillAlerts([]);
      return;
    }

    const canHandleBills = ['STAFF', 'WAITER', 'HOTEL_ADMIN', 'HOTEL_OWNER'].includes(user.role);

    const syncBillAlerts = async () => {
      if (!canHandleBills) return;
      try {
        const { data } = await api.get('/waiter/bill-requests');
        if (Array.isArray(data)) {
          setBillAlerts(
            data.map((s: any) => ({
              sessionId: String(s._id),
              tableNumber: s.isCounter
                ? s.token
                  ? `Counter ${s.token}`
                  : 'Counter'
                : String(s.tableId?.number || 'Table'),
              total: Number(s.totals?.total || 0),
            }))
          );
        }
      } catch {
        // silent background sync
      }
    };

    syncBillAlerts();

    const socket = io(API_ORIGIN, {
      transports: ['websocket', 'polling'],
      auth: { token: getAuthToken() },
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      socket.emit('join:hotel', activeHotelIdForEffects);
      syncBillAlerts();
    });

    socket.on('waiter:billRequested', (payload: any) => {
      if (!canHandleBills) return;
      const tbl = String(payload?.tableNumber || payload?.tableName || 'Table');
      const label = /^counter/i.test(tbl) ? tbl : `Table ${tbl}`;
      const amt = Number(payload?.totals?.total || 0);
      const sid = String(payload?.sessionId || `tmp-${Date.now()}`);
      playAlertSound('bill', [0, 350, 120, 350, 120, 350]);
      setBillAlerts(prev => {
        const filtered = prev.filter(a => a.sessionId !== sid);
        return [{ sessionId: sid, tableNumber: tbl, total: amt }, ...filtered];
      });
      showToast(
        amt > 0 ? `🧾 ${label} requested bill (₹${amt.toFixed(0)})!` : `🧾 ${label} requested the bill!`,
        'info'
      );
    });

    socket.on('waiter:billSettled', (payload: any) => {
      const sid = payload?.sessionId ? String(payload.sessionId) : null;
      if (sid) {
        setBillAlerts(prev => prev.filter(a => a.sessionId !== sid));
      } else {
        syncBillAlerts();
      }
    });

    socket.on('kitchen:newOrder', (order: any) => {
      if (user.role === 'WAITER') return;
      playAlertSound('order', [0, 260, 100, 260]);
      const isCounter = Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')));
      const label = isCounter
        ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
        : `Table ${order?.tableId?.number ?? ''}`;
      showToast(`🔔 New Order — ${label}`, 'success');
    });

    socket.on('waiter:orderReady', (order: any) => {
      if (user.role === 'KITCHEN') return;
      playAlertSound('ready', [0, 220, 100, 220]);
      const isCounter = Boolean(order?.sessionId?.isCounter || /^(counter|takeaway|parcel)$/i.test(String(order?.tableId?.number || '')));
      const label = isCounter
        ? (order?.sessionId?.token ? `Counter ${order.sessionId.token}` : 'Counter / Parcel')
        : `Table ${order?.tableId?.number ?? ''}`;
      showToast(`🍽️ ${label} order is READY!`, 'success');
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') syncBillAlerts();
    });

    // Only fallback poll if Socket.IO is disconnected and app is in foreground
    const poll = setInterval(() => {
      if (AppState.currentState === 'active' && !socket.connected) {
        syncBillAlerts();
      }
    }, 30000);

    return () => {
      socket.disconnect();
      appSub.remove();
      clearInterval(poll);
    };
  }, [user?._id, user?.role, activeHotelIdForEffects]);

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
    setSentryUser(u);
    if (u) {
      const userHotels: HotelSummary[] = u.hotels || [];
      setHotels(userHotels);
      const hid = u.profiles?.[0]?.hotelId || u.hotelIds?.[0] || u.hotelId || userHotels[0]?._id;
      const matched = userHotels.find(h => h._id === hid) || userHotels[0] || null;
      setSelectedHotel(matched);
      if (hid) setActiveHotelId(hid);
      if (u.role === 'WAITER') setStaffTab('floor');
      else if (u.role === 'STAFF') setStaffTab('kitchen');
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

  const TabIcon = ({ name, icon, label, badge }: { name: string, icon: any, label: string, badge?: number }) => {
    const isActive = adminTab === name;
    return (
      <TouchableOpacity 
        style={styles.tab} 
        onPress={() => setAdminTab(name)}
        activeOpacity={0.7}
      >
        <View style={{ position: 'relative' }}>
          <Feather name={icon} size={22} color={isActive ? colors.primary : colors.textMuted} />
          {badge && badge > 0 ? (
            <View style={styles.tabBadge}>
              <Text style={styles.tabBadgeText}>{badge > 9 ? '9+' : badge}</Text>
            </View>
          ) : null}
        </View>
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
        <TabIcon name="manage"     icon="grid"        label="Manage"   badge={billAlerts.length} />
        <TabIcon name="analytics"  icon="bar-chart-2" label="Reports"  />
        <TabIcon name="settings"   icon="settings"    label="Settings" />
      </View>
    </View>
  );

  const StaffTabIcon = ({ name, icon, label, badge }: { name: 'kitchen' | 'floor' | 'tables' | 'bills'; icon: any; label: string; badge?: number }) => {
    const isActive = staffTab === name;
    return (
      <TouchableOpacity
        style={styles.tab}
        onPress={() => setStaffTab(name)}
        activeOpacity={0.7}
      >
        <View style={{ position: 'relative' }}>
          <Feather name={icon} size={21} color={isActive ? colors.primary : colors.textMuted} />
          {badge && badge > 0 ? (
            <View style={styles.tabBadge}>
              <Text style={styles.tabBadgeText}>{badge > 9 ? '9+' : badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.tabText, { color: isActive ? colors.primary : colors.textMuted }]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const renderStaffView = (waiterOnly = false) => {
    const activeTab = waiterOnly && staffTab === 'kitchen' ? 'floor' : staffTab;
    return (
      <View style={styles.adminView}>
        <View style={styles.tabContent} key={activeHotelId}>
          {activeTab === 'kitchen' && <KitchenBoard />}
          {activeTab === 'floor' && <WaiterBoard />}
          {activeTab === 'tables' && <TableView mode="waiter" />}
          {activeTab === 'bills' && <BillsView mode="waiter" />}
        </View>

        <View style={[styles.bottomNav, { backgroundColor: colors.navBg, borderTopColor: colors.border }]}>
          {!waiterOnly && <StaffTabIcon name="kitchen" icon="coffee" label="Kitchen" />}
          <StaffTabIcon name="floor" icon="check-circle" label="Serve" badge={billAlerts.length} />
          <StaffTabIcon name="tables" icon="layout" label="Tables" badge={billAlerts.length} />
          <StaffTabIcon name="bills" icon="file-text" label="Bills" />
        </View>
      </View>
    );
  };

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
              {user.role === 'HOTEL_OWNER'
                ? 'Owner'
                : user.role === 'HOTEL_ADMIN'
                ? 'Manager'
                : user.role === 'KITCHEN'
                ? 'Chef'
                : user.role === 'WAITER'
                ? 'Waiter'
                : 'Staff'}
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

      {billAlerts.length > 0 && ['STAFF', 'WAITER', 'HOTEL_ADMIN', 'HOTEL_OWNER'].includes(user.role) ? (
        <View style={styles.billBanner}>
          <View style={styles.billBannerLeft}>
            <Feather name="bell" size={16} color="#fff" />
            <Text style={styles.billBannerText} numberOfLines={1}>
              {billAlerts.length === 1
                ? `Bill Requested — Table ${billAlerts[0].tableNumber}${billAlerts[0].total ? ` (₹${billAlerts[0].total.toFixed(0)})` : ''}`
                : `${billAlerts.length} Tables Requested Bill (${billAlerts.map(b => `T${b.tableNumber}`).slice(0, 3).join(', ')})`}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity
              onPress={() => {
                if (user.role === 'STAFF' || user.role === 'WAITER') setStaffTab('tables');
                else if (['HOTEL_ADMIN', 'HOTEL_OWNER'].includes(user.role)) setAdminTab('manage');
              }}
              style={styles.billBannerBtn}
              activeOpacity={0.85}
            >
              <Text style={styles.billBannerBtnText}>View &amp; Bill</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setBillAlerts([])}
              style={{ padding: 4 }}
              activeOpacity={0.7}
            >
              <Feather name="x" size={16} color="#fecdd3" />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {user.role === 'KITCHEN' && <KitchenBoard key={activeHotelId} />}
      {user.role === 'WAITER' && renderStaffView(true)}
      {user.role === 'STAFF' && renderStaffView(false)}
      {(user.role === 'HOTEL_ADMIN' || user.role === 'HOTEL_OWNER') && renderAdminView()}
    </SafeAreaView>
  );
}

function App() {
  return (
    <MobileErrorBoundary>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </MobileErrorBoundary>
  );
}

export default wrapWithSentry(App);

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
  tabBadge: {
    position: 'absolute',
    top: -5,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#e11d48',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  staffBillPill: {
    backgroundColor: '#e11d48',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  staffBillPillText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  billBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#be123c',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  billBannerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  billBannerText: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '800' },
  billBannerBtn: {
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  billBannerBtnText: { color: '#be123c', fontSize: 11, fontWeight: '900' },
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
