import 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigator from './src/navigation/AppNavigator';
import UpdatePrompt from './src/components/UpdatePrompt';
import { TerminosGate } from './src/components/Terminos';
import { getDC } from './src/lib/firebase';
import AvisosPush from './src/components/AvisosPush';
import { navigationRef } from './src/lib/navegacion';

getDC();

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <NavigationContainer ref={navigationRef}>
            <AppNavigator />
            <UpdatePrompt />
            <TerminosGate />
            <AvisosPush />
            <StatusBar style="light" />
          </NavigationContainer>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
