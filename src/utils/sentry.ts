import React from 'react';
import * as Sentry from '@sentry/react-native';

let mobileSentryReady = false;

export function initMobileSentry() {
  const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN || '').trim();
  if (!dsn || mobileSentryReady) return;
  try {
    Sentry.init({
      dsn,
      enabled: true,
      environment: typeof __DEV__ !== 'undefined' && __DEV__ ? 'development' : 'production',
      tracesSampleRate: 0.2,
    });
    mobileSentryReady = true;
  } catch {
    // Graceful no-op if native module is unavailable in custom dev clients
  }
}

export function setSentryUser(user: { _id?: string; email?: string; role?: string } | null) {
  if (!mobileSentryReady) return;
  try {
    if (user && user._id) {
      Sentry.setUser({
        id: String(user._id),
        email: user.email,
        username: user.role,
      });
    } else {
      Sentry.setUser(null);
    }
  } catch {
    // ignore
  }
}

export function captureMobileException(error: unknown, extra?: Record<string, any>) {
  if (!mobileSentryReady) return;
  try {
    Sentry.captureException(error, extra ? { extra } : undefined);
  } catch {
    // ignore
  }
}

export function wrapWithSentry<T extends React.ComponentType<any>>(Component: T): T {
  const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN || '').trim();
  if (!dsn) return Component;
  try {
    return Sentry.wrap(Component) as T;
  } catch {
    return Component;
  }
}
