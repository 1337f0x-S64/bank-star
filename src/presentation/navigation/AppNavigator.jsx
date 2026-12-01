/**
 * @file AppNavigator.jsx
 * @description Root navigation container and hierarchy for BankStar PFM,
 *              enforcing biometric gating on launch and foreground resume.
 * @standards SRS Alignment: FR-23, FR-24, FR-34, Section 4.1, Section 4.2, Section 7.1
 * @constitutional-mandates
 *   1. Lifecycle Disposal: AppState subscription is cleanly removed in useEffect cleanup.
 *   2. Root Authentication Gate: BiometricGate renders as a non-dismissible fullScreenModal on launch and foreground resume.
 */

import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import BiometricGateScreen from '../screens/BiometricGateScreen';
import DashboardScreen from '../screens/DashboardScreen';
import ExpenseHistoryScreen from '../screens/ExpenseHistoryScreen';
import AddEditExpenseScreen from '../screens/AddEditExpenseScreen';
import ReportsScreen from '../screens/ReportsScreen';
import ConverterScreen from '../screens/ConverterScreen';
import SettingsScreen from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();

/**
 * Standard screen options for all stack screens.
 */
const screenOptions = {
  headerStyle: {
    backgroundColor: '#0F172A',
  },
  headerTintColor: '#F8FAFC',
  headerTitleStyle: {
    fontWeight: '700',
  },
  contentStyle: {
    backgroundColor: '#0F172A',
  },
};

/**
 * Main application navigation component.
 *
 * @returns {React.ReactElement}
 */
export default function AppNavigator() {
  const navigationRef = useNavigationContainerRef();
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextAppState;

      // Re-gate financial views strictly when returning from background to active
      // (ignores brief 'inactive' transitions caused by OS Face ID / Biometric prompts).
      if (previousState === 'background' && nextAppState === 'active') {
        if (navigationRef.isReady()) {
          const currentRoute = navigationRef.getCurrentRoute();
          if (currentRoute && currentRoute.name !== 'BiometricGate') {
            navigationRef.navigate('BiometricGate', {
              reason: 'foreground_resume',
            });
          }
        }
      }
    });

    return () => {
      subscription?.remove?.();
    };
  }, [navigationRef]);

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="BiometricGate"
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
