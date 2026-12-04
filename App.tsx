import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  initializeDatabase,
  getCipherVersion,
  closeDatabase,
} from './src/data/database/SqlCipherClient';
import { seedDummyDataIfNeeded } from './src/data/seed/DummyDataSeeder';
import { VIEW_STATES } from './src/domain/models/schemas';
import { AppLifecycleProvider } from './src/presentation/context/AppLifecycleContext';
import AppNavigator from './src/presentation/navigation/AppNavigator';

export default function App() {
  const [viewState, setViewState] = useState<string>(VIEW_STATES.LOADING);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function initEncryptedStorage() {
      try {
        await initializeDatabase({ runMigrations: true });
        try {
          await seedDummyDataIfNeeded();
        } catch (seedError: any) {
          console.warn('[App] Demo data seeding skipped:', seedError?.message);
        }
        if (isMounted) {
          const version = getCipherVersion();
          setViewState(VIEW_STATES.SUCCESS);
          console.log(`[App] SQLCipher AES-256 active. Runtime PRAGMA cipher_version: ${version}`);
        }
      } catch (error: any) {
        if (isMounted) {
          setErrorMessage(error?.message || 'Database initialization failed.');
          setViewState(VIEW_STATES.ERROR);
          console.error('[App] Fail-Closed Security Lock:', error?.message);
        }
      }
    }

    initEncryptedStorage();

    return () => {
      isMounted = false;
      closeDatabase().catch(() => {});
    };
  }, []);

  if (viewState === VIEW_STATES.LOADING) {
    return (
      <View style={styles.container}>
        <StatusBar style="dark" />
        <View style={styles.card}>
          <ActivityIndicator size="large" color="#141619" />
          <Text style={styles.title}>Initializing Encrypted Vault</Text>
          <Text style={styles.subtitle}>Verifying SQLCipher & SecureStore Key...</Text>
        </View>
      </View>
    );
  }

  if (viewState === VIEW_STATES.ERROR) {
    return (
      <View style={styles.container}>
        <StatusBar style="dark" />
        <View style={styles.card}>
          <View style={styles.badgeError}>
            <Text style={styles.badgeText}>Security Guardrail Enforced</Text>
          </View>
          <Text style={styles.title}>Database Access Halted</Text>
          <Text style={styles.errorText}>
            Plaintext SQLite fallback is strictly prohibited by Mobile Systems Constitution (TC-08).
          </Text>
          <Text style={styles.errorDetails}>{errorMessage}</Text>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppLifecycleProvider>
        <AppNavigator />
      </AppLifecycleProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F6F8',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  badgeError: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    marginBottom: 16,
  },
  badgeText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#141619',
    marginTop: 14,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
    textAlign: 'center',
    marginBottom: 12,
  },
  errorDetails: {
    fontSize: 12,
    color: '#DC2626',
    textAlign: 'center',
    fontFamily: 'monospace',
  },
});
