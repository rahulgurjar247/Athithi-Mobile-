import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, Linking } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api, setAuthToken, WEB_ORIGIN } from '../api';
import { useAppTheme } from '../theme';

export default function Register({ onRegister, onNavigateLogin }: { onRegister: (user: any) => void, onNavigateLogin: () => void }) {
  const { colors } = useAppTheme();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: ''
  });
  
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/register', formData);
      setAuthToken(data.token);
      onRegister(data.user);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[styles.title, { color: colors.text }]}>Create Account</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>Sign up to create or join a hotel.</Text>
      
      <View style={styles.inputContainer}>
        <TextInput 
          style={styles.input} 
          placeholder="Full Name" 
          value={formData.name} 
          onChangeText={t => setFormData({...formData, name: t})}
        />
        <TextInput 
          style={styles.input} 
          placeholder="Email Address" 
          value={formData.email} 
          autoCapitalize="none"
          keyboardType="email-address"
          onChangeText={t => setFormData({...formData, email: t})}
        />
        <View style={styles.passwordContainer}>
          <TextInput 
            style={styles.passwordInput} 
            placeholder="Password" 
            secureTextEntry={!showPassword} 
            value={formData.password} 
            onChangeText={t => setFormData({...formData, password: t})} 
          />
          <TouchableOpacity style={styles.eyeIcon} onPress={() => setShowPassword(!showPassword)}>
            <Feather name={showPassword ? "eye" : "eye-off"} size={20} color="#9ca3af" />
          </TouchableOpacity>
        </View>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={loading || formData.password.length < 6}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign Up</Text>}
      </TouchableOpacity>

      <TouchableOpacity onPress={onNavigateLogin} style={styles.linkBtn}>
        <Text style={styles.linkText}>Already have an account? Sign In</Text>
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 25, backgroundColor: '#f9fafb' },
  title: { fontSize: 32, fontWeight: '900', color: '#111827', marginBottom: 10, letterSpacing: -0.5 },
  subtitle: { fontSize: 15, color: '#6b7280', marginBottom: 30, lineHeight: 22 },
  inputContainer: { gap: 16, marginBottom: 25 },
  input: { backgroundColor: '#fff', padding: 18, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', fontSize: 15 },
  passwordContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  passwordInput: { flex: 1, padding: 18, fontSize: 15 },
  eyeIcon: { padding: 15 },
  bicInput: { borderColor: '#111827', borderWidth: 2, fontSize: 20, textAlign: 'center', letterSpacing: 8, fontWeight: 'bold', backgroundColor: '#f3f4f6' },
  button: { backgroundColor: '#111827', padding: 18, borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  error: { color: '#ef4444', textAlign: 'center', marginBottom: 15, fontWeight: '500' },
  linkBtn: { marginTop: 25, alignItems: 'center' },
  linkText: { color: '#4b5563', fontWeight: '600', fontSize: 15 }
});
