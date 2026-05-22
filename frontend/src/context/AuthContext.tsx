import React, { createContext, useState, useEffect, useContext } from 'react';
import { Platform } from 'react-native';

// Robust Storage Interface supporting Web (localStorage) and Mobile (AsyncStorage fallback)
const Storage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      if (Platform.OS === 'web') {
        return localStorage.getItem(key);
      } else {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        return await AsyncStorage.getItem(key);
      }
    } catch (e) {
      console.warn('Storage read error, falling back to memory:', e);
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      if (Platform.OS === 'web') {
        localStorage.setItem(key, value);
      } else {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        await AsyncStorage.setItem(key, value);
      }
    } catch (e) {
      console.warn('Storage write error:', e);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      if (Platform.OS === 'web') {
        localStorage.removeItem(key);
      } else {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        await AsyncStorage.removeItem(key);
      }
    } catch (e) {
      console.warn('Storage remove error:', e);
    }
  },
};

export interface UserProfile {
  id: string;
  username: string;
  avatarUrl?: string;
  createdAt?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  backendUrl: string;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signup: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Automatically resolve backend URL depending on environment
// For localhost web vs android emulator (10.0.2.2)
const DEFAULT_BACKEND_URL = Platform.select({
  android: 'http://10.0.2.2:5000',
  default: typeof window !== 'undefined' && window.location ? window.location.origin : 'http://localhost:5000',
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const backendUrl = DEFAULT_BACKEND_URL;

  useEffect(() => {
    // Restore session from cache on app startup
    const bootstrapAsync = async () => {
      try {
        const cachedToken = await Storage.getItem('auth_token');
        const cachedUser = await Storage.getItem('auth_user');

        if (cachedToken && cachedUser) {
          setToken(cachedToken);
          setUser(JSON.parse(cachedUser));
        }
      } catch (e) {
        console.warn('Restoring credentials failed:', e);
      } finally {
        setIsLoading(false);
      }
    };

    bootstrapAsync();
  }, []);

  const login = async (username: string, password: string) => {
    try {
      const response = await fetch(`${backendUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        return { success: false, error: data.error || 'Authentication failed' };
      }

      setToken(data.token);
      setUser(data.user);

      await Storage.setItem('auth_token', data.token);
      await Storage.setItem('auth_user', JSON.stringify(data.user));

      return { success: true };
    } catch (err: any) {
      console.error('Login service exception:', err);
      return { success: false, error: 'Server is currently unreachable.' };
    }
  };

  const signup = async (username: string, password: string) => {
    try {
      const response = await fetch(`${backendUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        return { success: false, error: data.error || 'Registration failed' };
      }

      setToken(data.token);
      setUser(data.user);

      await Storage.setItem('auth_token', data.token);
      await Storage.setItem('auth_user', JSON.stringify(data.user));

      return { success: true };
    } catch (err: any) {
      console.error('Signup service exception:', err);
      return { success: false, error: 'Server is currently unreachable.' };
    }
  };

  const logout = async () => {
    setUser(null);
    setToken(null);
    await Storage.removeItem('auth_token');
    await Storage.removeItem('auth_user');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        isLoading,
        backendUrl,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be wrapped within AuthProvider');
  }
  return context;
};
