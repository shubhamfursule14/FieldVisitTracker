import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LogVisitScreen } from '../screens/LogVisitScreen';
import { TodayVisitsScreen } from '../screens/TodayVisitsScreen';
import { COLORS } from '../theme/colors';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="TodayVisits"
        screenOptions={{
          headerStyle: {
            backgroundColor: COLORS.surface,
          },
          headerTintColor: COLORS.textPrimary,
          headerTitleStyle: {
            fontWeight: '700',
            fontSize: 18,
          },
          headerShadowVisible: false,
          contentStyle: {
            backgroundColor: COLORS.background,
          },
        }}>
        <Stack.Screen
          name="TodayVisits"
          component={TodayVisitsScreen}
          options={{
            title: "Today's Visits",
          }}
        />
        <Stack.Screen
          name="LogVisit"
          component={LogVisitScreen}
          options={{
            title: 'Log a Visit',
            headerBackTitle: 'Visits',
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
