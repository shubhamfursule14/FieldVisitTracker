import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { VisitsProvider } from './src/hooks/useVisits';
import { AppNavigator } from './src/navigation/AppNavigator';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <VisitsProvider>
        <AppNavigator />
      </VisitsProvider>
    </SafeAreaProvider>
  );
}

export default App;
