'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Database, Loader2, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useFirebase } from '@/contexts/FirebaseContext';
import { useDatabaseManager } from '@/hooks/use-database-manager';
import { useToast } from '@/hooks/use-toast';

export default function FirebaseMirrorCard() {
  const { firebaseUser, authReady, isAdminFirebase, signInWithGoogle, signOutFirebase } = useFirebase();
  const { syncToFirebase, dataSource } = useDatabaseManager<{ users: any[]; rides: any[] }>();
  const { toast } = useToast();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
      toast({
        title: 'Conta Google Conectada',
        description: 'Autenticação Firebase pronta para espelhar e ler dados em contingência.',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao Conectar Google',
        description: error?.message || 'Não foi possível autenticar com o Google.',
      });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const { usersSynced, ridesSynced } = await syncToFirebase();
      toast({
        title: 'Espelhamento Concluído',
        description: `${usersSynced} usuários (sem imagens) e ${ridesSynced} corridas copiados para o Firebase.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Falha ao Espelhar',
        description: error?.message || 'Não foi possível copiar os dados para o Firebase.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Database className="h-5 w-5" />
          Espelho de Contingência Firebase (Usuários e Corridas)
        </CardTitle>
        <CardDescription>
          O GitHub continua como armazenamento principal (incluindo imagens). O Firebase salva apenas o banco de usuários e o histórico de corridas, sem Firebase Storage ou imagens, como cópia de segurança caso o GitHub fique indisponível.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-sm text-muted-foreground space-y-1">
          <p>
            Fonte em uso: <span className="font-medium text-foreground">
              {dataSource === 'github'
                ? 'GitHub (Principal)'
                : dataSource === 'firebase-fallback'
                ? 'Firebase (Espelho de Contingência)'
                : 'Cópia Local (Somente leitura)'}
            </span>
          </p>
          {authReady && firebaseUser && (
            <p>
              Sessão Google: <span className="font-medium text-foreground">{firebaseUser.email}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!authReady ? (
            <Button variant="outline" disabled>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Carregando...
            </Button>
          ) : !firebaseUser ? (
            <Button onClick={handleGoogleSignIn} disabled={isSigningIn}>
              {isSigningIn ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="mr-2 h-4 w-4" />
              )}
              Entrar com Google (Firebase)
            </Button>
          ) : (
            <>
              {isAdminFirebase && (
                <Button onClick={handleSync} disabled={isSyncing}>
                  {isSyncing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-2 h-4 w-4" />
                  )}
                  Copiar GitHub → Firebase
                </Button>
              )}
              <Button variant="outline" onClick={signOutFirebase}>
                <LogOut className="mr-2 h-4 w-4" />
                Desconectar Google
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
