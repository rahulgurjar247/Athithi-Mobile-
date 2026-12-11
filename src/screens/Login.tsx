import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Modal, Linking } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api, setAuthToken, WEB_ORIGIN } from '../api';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';

export default function Login({ onLogin, onNavigateRegister }: { onLogin: (user: any) => void, onNavigateRegister: () => void }) {
  const { colors } = useAppTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'email' | 'otp'>('email');
  const [resetEmail, setResetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      showToast('Please enter email and password', 'error');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { email: email.trim(), password });
      setAuthToken(data.token);
      showToast(`Welcome back, ${data.user?.name?.split(' ')[0] || 'there'}! 👋`, 'success');
      onLogin(data.user);
    } catch (err: any) {
      if (err.response?.data?.message) {
        showToast(err.response.data.message, 'error');
      } else if (err.message?.includes('Network Error')) {
        showToast('Cannot reach server. Check Wi-Fi!', 'error');
      } else {
        showToast('Login failed. Check credentials.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const openForgotModal = () => {
    setResetEmail(email.trim());
    setResetStep('email');
    setOtp('');
    setNewPassword('');
    setDevOtpHint('');
    setForgotOpen(true);
  };

  const handleSendOtp = async () => {
    if (!resetEmail.trim()) {
      showToast('Enter your registered email', 'error');
      return;
    }
    setResetLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: resetEmail.trim() });
      setDevOtpHint(data.devOtp || '');
      setResetStep('otp');
      showToast('OTP sent! Valid for 10 mins.', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Could not send OTP', 'error');
    } finally {
      setResetLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!otp.trim() || newPassword.length < 6) {
      showToast('Enter 6-digit OTP and password (min 6 chars)', 'error');
      return;
    }
    setResetLoading(true);
    try {
      await api.post('/auth/reset-password', {
        email: resetEmail.trim(),
        otp: otp.trim(),
        newPassword
      });
      setEmail(resetEmail.trim());
      setPassword('');
      setForgotOpen(false);
      showToast('Password reset! Please login.', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Reset failed', 'error');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <View style={[styles.logoBadge, { backgroundColor: colors.primary }]}>
          <Text style={styles.logoText}>AF</Text>
        </View>
        <Text style={[styles.brandName, { color: colors.text }]}>AtithiFlow</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Hospitality in Motion • Staff & Admin Portal</Text>
      </View>
      
      <View style={styles.inputContainer}>
        <TextInput 
          style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]} 
          placeholder="Email Address" 
          placeholderTextColor={colors.textMuted}
          value={email} 
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <View style={[styles.passwordContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TextInput 
            style={[styles.passwordInput, { color: colors.text }]} 
            placeholder="Password" 
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword} 
            value={password} 
            onChangeText={setPassword} 
          />
          <TouchableOpacity style={styles.eyeIcon} onPress={() => setShowPassword(!showPassword)}>
            <Feather name={showPassword ? "eye" : "eye-off"} size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={openForgotModal} style={styles.forgotBtn}>
          <Text style={[styles.forgotText, { color: colors.primary }]}>Forgot Password?</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={[styles.button, { backgroundColor: colors.primary }]} onPress={handleLogin} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Login</Text>}
      </TouchableOpacity>

      <TouchableOpacity onPress={onNavigateRegister} style={styles.linkBtn}>
        <Text style={[styles.linkText, { color: colors.primary }]}>Don't have an account? Create one</Text>
      </TouchableOpacity>

      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 18 }}>
        <TouchableOpacity onPress={() => Linking.openURL(`${WEB_ORIGIN}/privacy`).catch(() => {})}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>Privacy Policy</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 12, color: colors.textMuted }}>•</Text>
        <TouchableOpacity onPress={() => Linking.openURL(`${WEB_ORIGIN}/terms`).catch(() => {})}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>Terms</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.apiInfo}>v1.0 • AtithiFlow</Text>

      {/* Forgot Password Modal */}
      <Modal visible={forgotOpen} transparent animationType="slide" onRequestClose={() => setForgotOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset Password</Text>
              <TouchableOpacity onPress={() => setForgotOpen(false)}>
                <Feather name="x" size={22} color="#6b7280" />
              </TouchableOpacity>
            </View>

            {resetStep === 'email' ? (
              <>
                <Text style={styles.modalSub}>Enter your registered email to get a 6-digit OTP.</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Registered Email"
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                <TouchableOpacity style={styles.button} onPress={handleSendOtp} disabled={resetLoading}>
                  {resetLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send OTP</Text>}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalSub}>Enter the 6-digit OTP for {resetEmail}</Text>
                {devOtpHint ? (
                  <View style={styles.devOtpBanner}>
                    <Text style={styles.devOtpText}>Dev OTP: {devOtpHint}</Text>
                  </View>
                ) : null}
                <TextInput
                  style={[styles.modalInput, { textAlign: 'center', letterSpacing: 6, fontWeight: '700' }]}
                  placeholder="6-Digit OTP"
                  value={otp}
                  onChangeText={setOtp}
                  keyboardType="numeric"
                  maxLength={6}
                />
                <TextInput
                  style={styles.modalInput}
                  placeholder="New Password (min 6 chars)"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                />
                <TouchableOpacity style={styles.button} onPress={handleResetPassword} disabled={resetLoading}>
                  {resetLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Reset Password</Text>}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 25, backgroundColor: '#f9fafb' },
  header: { alignItems: 'center', marginBottom: 35 },
  logoBadge: { width: 54, height: 54, borderRadius: 16, backgroundColor: '#0284c7', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoText: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  brandName: { fontSize: 28, fontWeight: '900', color: '#0f172a', marginBottom: 4, letterSpacing: -0.5 },
  subtitle: { fontSize: 16, color: '#6b7280', textAlign: 'center' },
  inputContainer: { gap: 15, marginBottom: 25 },
  input: { backgroundColor: '#fff', padding: 18, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', fontSize: 16 },
  passwordContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  passwordInput: { flex: 1, padding: 18, fontSize: 16 },
  eyeIcon: { padding: 15 },
  forgotBtn: { alignSelf: 'flex-end' },
  forgotText: { color: '#0284c7', fontWeight: '700', fontSize: 13 },
  button: { backgroundColor: '#111827', padding: 18, borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  linkBtn: { marginTop: 25, alignItems: 'center' },
  linkText: { color: '#4b5563', fontWeight: '600', fontSize: 15 },
  apiInfo: { marginTop: 20, textAlign: 'center', fontSize: 12, color: '#9ca3af' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  modalSub: { fontSize: 13, color: '#64748b' },
  modalInput: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 15, fontSize: 15 },
  devOtpBanner: { backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0', borderRadius: 10, padding: 10 },
  devOtpText: { color: '#065f46', fontWeight: '800', fontSize: 13, textAlign: 'center' }
});
