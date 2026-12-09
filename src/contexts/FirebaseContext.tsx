'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';

export const ADMIN_FIREBASE_EMAILS = [
  'daniel.kokynhw@gmail.com',
  'julianoceolin478@gmail.com',
];

export interface FirebaseContextType {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  isAdminFirebase: boolean;
  signInWithGoogle: () => Promise<FirebaseUser>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextType | undefined>(undefined);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    setFirebaseUser(result.user);
    return result.user;
  }, []);

  const signOutFirebase = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
  }, []);

  const isAdminFirebase = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser.email &&
      ADMIN_FIREBASE_EMAILS.includes(firebaseUser.email)
  );

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        isAdminFirebase,
        signInWithGoogle,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextType {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    return {
      firebaseUser: null,
      authReady: false,
      isAdminFirebase: false,
      signInWithGoogle: async () => {
        const result = await signInWithPopup(auth, googleProvider);
        return result.user;
      },
      signOutFirebase: async () => {
        await signOut(auth);
      },
    };
  }
  return ctx;
}
