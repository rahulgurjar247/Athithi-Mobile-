import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';

export type ToastType = 'success' | 'error' | 'info';

let _showToast: ((msg: string, type?: ToastType) => void) | null = null;

export const showToast = (msg: string, type: ToastType = 'info') => {
  _showToast?.(msg, type);
};

export function Toast() {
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
    return () => {
      _showToast = null;
    };
  }, [opacity]);

  if (!visible) return null;

  const bgColor = type === 'success' ? '#10b981' : type === 'error' ? '#ef4444' : '#0ea5e9';
  return (
    <Animated.View style={[toastStyles.container, { backgroundColor: bgColor, opacity }]}>
      <Feather
        name={type === 'success' ? 'check-circle' : type === 'error' ? 'alert-circle' : 'info'}
        size={16}
        color="#fff"
      />
      <Text style={toastStyles.text}>{message}</Text>
    </Animated.View>
  );
}

const toastStyles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 9999,
  },
  text: { color: '#fff', fontWeight: '700', fontSize: 14, flex: 1 },
});
