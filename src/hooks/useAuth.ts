
'use client';
import { useContext } from 'react';
import { AuthContext, AuthContextType } from '@/contexts/AuthContext';

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    return {
      user: null,
      isLoggedIn: false,
      isLoading: true,
      login: async () => {
        throw new Error('Sessão ainda inicializando.');
      },
      logout: () => {},
      setUser: () => {},
    };
  }
  return context;
};
