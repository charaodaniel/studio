'use client';

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string | null;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Erro inesperado na aplicação.' };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('FirebaseErrorBoundary caught error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-muted/40">
          <Card className="max-w-lg w-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                Ocorreu um erro de sincronização
              </CardTitle>
              <CardDescription>
                Não foi possível concluir a operação no espelho Firebase. Você pode recarregar e continuar usando o sistema normalmente.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {this.state.message && (
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto max-h-40 whitespace-pre-wrap break-all">
                  {this.state.message}
                </pre>
              )}
              <Button onClick={this.handleReset} className="w-full">
                <RotateCcw className="mr-2 h-4 w-4" />
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
