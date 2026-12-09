'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from './use-toast';
import localDatabase from '@/database/banco.json';
import { useFirebase } from '@/contexts/FirebaseContext';
import {
  fetchDatabaseFromFirestoreFallback,
  mirrorAllUsersAndRidesToFirestore,
  mirrorDeltaToFirestore,
  type RawDatabaseShape,
} from '@/lib/firebase-mirror';
import { auth } from '@/lib/firebase';

export type DataSourceMode = 'github' | 'firebase-fallback' | 'local-fallback';

export interface DatabaseState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  dataSource: DataSourceMode;
  saveData: (getNewData: (currentData: T) => T) => Promise<void>;
  fetchData: () => Promise<T | null>;
  syncToFirebase: () => Promise<{ usersSynced: number; ridesSynced: number }>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let fallbackToastShown = false;
let sharedCachedData: RawDatabaseShape | null = null;
let sharedDataSource: DataSourceMode = 'github';
let inFlightFetch: Promise<{ data: RawDatabaseShape; source: DataSourceMode }> | null = null;

export function useDatabaseManager<T>(initialData: T | null = null): DatabaseState<T> {
  const { toast } = useToast();
  const { authReady, firebaseUser } = useFirebase();
  const [data, setData] = useState<T | null>(initialData);
  const [dataSource, setDataSource] = useState<DataSourceMode>('github');
  const [isLoading, setIsLoading] = useState<boolean>(!initialData);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const prevFirebaseUidRef = useRef<string | null>(null);

  const API_URL = '/api/save-content';

  const fetchData = useCallback(async (): Promise<T | null> => {
    setIsLoading(true);
    setError(null);

    try {
      if (!inFlightFetch) {
        inFlightFetch = (async () => {
          // 1. Primary path: GitHub API (/api/save-content)
          try {
            const response = await fetch(API_URL);
            if (response.ok) {
              const { content } = await response.json();
              const parsed = JSON.parse(content) as RawDatabaseShape;
              return { data: parsed, source: 'github' as DataSourceMode };
            }
          } catch {
            // Network/GitHub unavailable -> fall through to Firestore mirror
          }

          // 2. Fallback path: Firebase Firestore mirror (users + rides, no images)
          const baseLocal = (sharedCachedData || (localDatabase as unknown as RawDatabaseShape));
          if (auth.currentUser?.emailVerified) {
            try {
              const firebaseData = await fetchDatabaseFromFirestoreFallback(baseLocal);
              if (firebaseData) {
                return { data: firebaseData, source: 'firebase-fallback' as DataSourceMode };
              }
            } catch (fbErr) {
              console.warn('Firestore fallback fetch failed, using local fallback:', fbErr);
            }
          }

          // 3. Final read-only graceful fallback: bundled banco.json
          return { data: baseLocal, source: 'local-fallback' as DataSourceMode };
        })();
      }

      const result = await inFlightFetch;
      sharedCachedData = result.data;
      sharedDataSource = result.source;
      setData(result.data as T);
      setDataSource(result.source);

      if (result.source === 'firebase-fallback' && !fallbackToastShown) {
        fallbackToastShown = true;
        toast({
          title: 'Modo Espelho Firebase Ativo',
          description: 'GitHub indisponível no momento. Usuários e corridas carregados do espelho Firebase.',
        });
      }

      return result.data as T;
    } catch (err: any) {
      console.error('useDatabaseManager fetch error:', err);
      setError(err.message || 'Erro desconhecido ao carregar dados.');
      toast({
        variant: 'destructive',
        title: 'Erro ao Carregar Dados',
        description: err.message,
      });
      return null;
    } finally {
      inFlightFetch = null;
      setIsLoading(false);
    }
  }, [toast]);

  const saveData = async (getNewData: (currentData: T) => T) => {
    setIsSaving(true);
    setError(null);
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts) {
      try {
        // 1. Primary path: Get most recent data from GitHub server
        const currentDataResponse = await fetch(API_URL);
        if (!currentDataResponse.ok) {
          throw new Error('GitHub_UNAVAILABLE');
        }

        const { content } = await currentDataResponse.json();
        const currentData = JSON.parse(content) as T;

        // 2. Apply intended mutation
        const newData = getNewData(currentData);

        // 3. Save full payload (including images) to GitHub
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: JSON.stringify(newData, null, 2) }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          if (errorData.error_code === 'CONFLICT' && attempts < maxAttempts - 1) {
            attempts++;
            toast({
              title: 'Conflito de Versão Detectado',
              description: `Tentando salvar novamente (tentativa ${attempts}/${maxAttempts - 1}).`,
            });
            await sleep(1000 * attempts);
            continue;
          }
          throw new Error('GitHub_UNAVAILABLE');
        }

        // GitHub succeeded! Update state & mirror delta (users + rides, no images) to Firebase
        sharedCachedData = newData as unknown as RawDatabaseShape;
        sharedDataSource = 'github';
        setData(newData);
        setDataSource('github');

        if (auth.currentUser?.emailVerified) {
          try {
            await mirrorDeltaToFirestore(
              currentData as unknown as RawDatabaseShape,
              newData as unknown as RawDatabaseShape
            );
          } catch (mirrorErr) {
            console.warn('Falha ao espelhar delta no Firebase (GitHub salvo com sucesso):', mirrorErr);
          }
        }

        setIsSaving(false);
        return;
      } catch (err: any) {
        const isGithubUnavailable =
          err?.message === 'GitHub_UNAVAILABLE' ||
          err?.name === 'TypeError' ||
          String(err?.message || '').includes('Failed to fetch');

        if (!isGithubUnavailable) {
          console.error(`useDatabaseManager save error (attempt ${attempts + 1}):`, err);
          setError(err.message || 'Erro desconhecido ao salvar dados.');
          toast({
            variant: 'destructive',
            title: 'Erro ao Salvar',
            description: err.message,
          });
          setIsSaving(false);
          throw err;
        }

        // Fallback path: Save users (no images) & rides to Firebase mirror when GitHub is down
        if (!auth.currentUser?.emailVerified) {
          const authErr = new Error(
            'GitHub indisponível. Conecte sua conta Google no painel para salvar no espelho Firebase.'
          );
          setError(authErr.message);
          toast({
            variant: 'destructive',
            title: 'GitHub Indisponível',
            description: authErr.message,
          });
          setIsSaving(false);
          throw authErr;
        }

        try {
          const baseLocal = sharedCachedData || (localDatabase as unknown as RawDatabaseShape);
          const remoteBase =
            (await fetchDatabaseFromFirestoreFallback(baseLocal)) || baseLocal;
          const newData = getNewData(remoteBase as unknown as T);
          const newShape = newData as unknown as RawDatabaseShape;

          await mirrorDeltaToFirestore(remoteBase, newShape);

          sharedCachedData = newShape;
          sharedDataSource = 'firebase-fallback';
          setData(newData);
          setDataSource('firebase-fallback');
          toast({
            title: 'Salvo no Espelho Firebase',
            description: 'GitHub indisponível — usuários e corridas salvos no Firebase (sem imagens).',
          });
          setIsSaving(false);
          return;
        } catch (fbSaveErr: any) {
          console.error('Fallback Firebase save failed:', fbSaveErr);
          setError(fbSaveErr.message || 'Falha ao salvar no espelho Firebase.');
          toast({
            variant: 'destructive',
            title: 'Erro ao Salvar no Espelho',
            description: fbSaveErr.message || 'Não foi possível salvar no Firebase.',
          });
          setIsSaving(false);
          throw fbSaveErr;
        }
      }
    }

    toast({
      variant: 'destructive',
      title: 'Falha Crítica ao Salvar',
      description: 'Não foi possível salvar suas alterações após várias tentativas. Por favor, recarregue a página.',
      duration: 10000,
    });
    setIsSaving(false);
  };

  const syncToFirebase = useCallback(async () => {
    const sourceData =
      (data as unknown as RawDatabaseShape) ||
      sharedCachedData ||
      (localDatabase as unknown as RawDatabaseShape);
    return mirrorAllUsersAndRidesToFirestore(
      sourceData.users || [],
      sourceData.rides || []
    );
  }, [data]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // If user connects Google/Firebase while GitHub is offline, re-fetch to pull live Firestore fallback
  useEffect(() => {
    if (!authReady) return;
    const currentUid = firebaseUser?.emailVerified ? firebaseUser.uid : null;
    if (currentUid && prevFirebaseUidRef.current !== currentUid && sharedDataSource !== 'github') {
      prevFirebaseUidRef.current = currentUid;
      inFlightFetch = null;
      fetchData();
    } else {
      prevFirebaseUidRef.current = currentUid;
    }
  }, [authReady, firebaseUser, fetchData]);

  return {
    data,
    isLoading: isLoading || isSaving,
    error,
    dataSource,
    saveData,
    fetchData,
    syncToFirebase,
  };
}
