import React, { useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, StatusBar } from 'react-native';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { SocketProvider, useSocket } from './src/context/SocketContext';
import { COLORS } from './src/theme/colors';

// Screens
import { LoginScreen } from './src/screens/LoginScreen';
import { ChatListScreen } from './src/screens/ChatListScreen';
import { ChatRoomScreen } from './src/screens/ChatRoomScreen';
import { CreateGroupScreen } from './src/screens/CreateGroupScreen';

type ScreenState = 'LOGIN' | 'CHAT_LIST' | 'CHAT_ROOM' | 'CREATE_GROUP';

const AppNavigator: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const [currentScreen, setCurrentScreen] = useState<ScreenState>('LOGIN');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  // -------------------------------------------------------------
  // STATE NAVIGATION ROUTER
  // -------------------------------------------------------------
  React.useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated) {
      setCurrentScreen('CHAT_LIST');
    } else {
      setCurrentScreen('LOGIN');
    }
  }, [isAuthenticated, isLoading]);

  // Loading / Splash View
  if (isLoading) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.background} />
        <Text style={styles.splashIcon}>💬</Text>
        <Text style={styles.splashLogo}>ConvoReal</Text>
        <Text style={styles.splashText}>Establishing secure gateway...</Text>
        <ActivityIndicator size="small" color={COLORS.primary} style={{ marginTop: 24 }} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.surface} />
      
      {currentScreen === 'LOGIN' && (
        <LoginScreen onAuthSuccess={() => setCurrentScreen('CHAT_LIST')} />
      )}

      {currentScreen === 'CHAT_LIST' && (
        <ChatListScreen
          onSelectRoom={(roomId) => {
            setSelectedRoomId(roomId);
            setCurrentScreen('CHAT_ROOM');
          }}
          onNavigateToGroup={() => setCurrentScreen('CREATE_GROUP')}
        />
      )}

      {currentScreen === 'CHAT_ROOM' && selectedRoomId && (
        <ChatRoomScreen
          roomId={selectedRoomId}
          onBack={() => setCurrentScreen('CHAT_LIST')}
        />
      )}

      {currentScreen === 'CREATE_GROUP' && (
        <CreateGroupScreen
          onBack={() => setCurrentScreen('CHAT_LIST')}
          onCreateSuccess={(roomId) => {
            setSelectedRoomId(roomId);
            setCurrentScreen('CHAT_ROOM');
          }}
        />
      )}
    </View>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <AppNavigator />
      </SocketProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  splashContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  splashIcon: {
    fontSize: 64,
    marginBottom: 12,
  },
  splashLogo: {
    fontSize: 36,
    fontWeight: '900',
    color: COLORS.textPrimary,
    letterSpacing: 0.5,
  },
  splashText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 8,
  },
});
