/**
 * @file AppNavigator.jsx
 * @description Root navigation container and hierarchy for BankStar PFM,
 *              enforcing biometric gating on launch and foreground resume via AppLifecycleProvider.
 * @standards SRS Alignment: FR-23, FR-29, FR-34, NFR-08, TC-10, Section 4.1, Section 4.2, Section 7.1
 * @constitutional-mandates
 *   1. Single Root Listener: Consumes AppLifecycleProvider (mounting one if standalone) with zero duplicate listeners.
 *   2. Root Authentication Gate: BiometricGate renders as a non-dismissible fullScreenModal on launch and foreground resume.
 */

import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import {
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import {
  AppLifecycleProvider,
  useAppLifecycle,
  useOptionalAppLifecycle,
} from '../context/AppLifecycleContext';
import BiometricGateScreen from '../screens/BiometricGateScreen';
import DashboardScreen from '../screens/DashboardScreen';
import ExpenseHistoryScreen from '../screens/ExpenseHistoryScreen';
import AddEditExpenseScreen from '../screens/AddEditExpenseScreen';
import ReportsScreen from '../screens/ReportsScreen';
import ConverterScreen from '../screens/ConverterScreen';
import SettingsScreen from '../screens/SettingsScreen';
import IncomeScreen from '../screens/IncomeScreen';

const Stack = createNativeStackNavigator();

/**
 * Standard screen options for all stack screens.
 */
const screenOptions = {
  headerStyle: {
    backgroundColor: '#F5F6F8',
  },
  headerTintColor: '#141619',
  headerTitleStyle: {
    fontWeight: '700',
    color: '#141619',
  },
  headerShadowVisible: false,
  contentStyle: {
    backgroundColor: '#F5F6F8',
  },
};

function AppNavigatorContent() {
  const navigationRef = useNavigationContainerRef();
  const {
    resumeCount,
    isSessionLocked,
    biometricLockEnabled,
    isSettingsHydrated,
  } = useAppLifecycle();
  const lastHandledResumeRef = useRef(resumeCount);

  useEffect(() => {
    if (resumeCount <= lastHandledResumeRef.current) {
      return;
    }
    lastHandledResumeRef.current = resumeCount;

    if (biometricLockEnabled && isSessionLocked && navigationRef.isReady()) {
      const currentRoute = navigationRef.getCurrentRoute();
      if (currentRoute && currentRoute.name !== 'BiometricGate') {
        navigationRef.navigate('BiometricGate', {
          reason: 'foreground_resume',
        });
      }
    }
  }, [resumeCount, isSessionLocked, biometricLockEnabled, navigationRef]);

  if (!isSettingsHydrated) {
    return <View style={{ flex: 1, backgroundColor: '#F5F6F8' }} />;
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName={biometricLockEnabled ? 'BiometricGate' : 'Dashboard'}
        screenOptions={screenOptions}
      >
        <Stack.Screen
          name="BiometricGate"
          component={BiometricGateScreen}
          options={{
            headerShown: false,
            title: 'Security Gate',
            presentation: 'fullScreenModal',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{
            title: 'BankStar PFM',
            headerBackVisible: false,
          }}
        />
        <Stack.Screen
          name="ExpenseHistory"
          component={ExpenseHistoryScreen}
          options={{
            title: 'Expense History',
          }}
        />
        <Stack.Screen
          name="AddEditExpense"
          component={AddEditExpenseScreen}
          options={{
            title: 'Add Expense',
            presentation: 'modal',
          }}
        />
        <Stack.Screen
          name="Reports"
          component={ReportsScreen}
          options={{
            title: 'Spending Reports',
          }}
        />
        <Stack.Screen
          name="Income"
          component={IncomeScreen}
          options={{
            title: 'Income & Budget',
          }}
        />
        <Stack.Screen
          name="Converter"
          component={ConverterScreen}
          options={{
            title: 'Currency Converter',
          }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{
            title: 'Settings',
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

/**
 * Main application navigation component.
 * Automatically mounts AppLifecycleProvider if rendered standalone outside App.tsx.
 *
 * @returns {React.ReactElement}
 */
export default function AppNavigator() {
  const existingLifecycle = useOptionalAppLifecycle();

  if (existingLifecycle) {
    return <AppNavigatorContent />;
  }

  return (
    <AppLifecycleProvider>
      <AppNavigatorContent />
    </AppLifecycleProvider>
  );
}
