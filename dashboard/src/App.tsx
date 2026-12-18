import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { Toaster } from 'sonner';
import { router } from '@/router/router';
import {
  API_CONFIG_ERROR,
  refreshAccessToken,
  registerSessionCallbacks,
  setAccessToken,
} from '@/services/apiClient';
import { erpApi } from '@/services/erpApi';
import { useErpStore } from '@/store/useErpStore';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

function SessionBootstrapper({ children }: { children: React.ReactNode }) {
  const { setSession, clearSession, setMustChangePassword } = useErpStore();

  React.useEffect(() => {
    let active = true;

    const hydrate = async () => {
      const token = await refreshAccessToken();
      if (!active) return;
      if (!token) {
        clearSession();
        return;
      }
      try {
        const me = await erpApi.getMe();
        if (!active) return;
        setSession(me.data);
      } catch {
        if (!active) return;
        setAccessToken(null);
        clearSession();
      }
    };

    registerSessionCallbacks({
      onSessionExpired: () => {
        setAccessToken(null);
        clearSession();
        queryClient.clear();
      },
      onPasswordChangeRequired: () => {
        setMustChangePassword(true);
      },
      onCrossTabSync: async (ev) => {
        if (ev.type === 'LOGOUT') {
          setAccessToken(null);
          clearSession();
          queryClient.clear();
          return;
        }
        if (ev.type === 'LOGIN' || ev.type === 'PASSWORD_CHANGED') {
          queryClient.clear();
          await hydrate();
        }
      },
    });

    void hydrate();

    return () => {
      active = false;
    };
  }, [setSession, clearSession, setMustChangePassword]);

  return <>{children}</>;
}

export default function App() {
  if (API_CONFIG_ERROR) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-md rounded-xl border border-destructive/40 bg-card p-6 shadow-sm">
          <h1 className="text-base font-semibold text-destructive">
            Dashboard API Configuration Error
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{API_CONFIG_ERROR}</p>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SessionBootstrapper>
        <RouterProvider router={router} />
      </SessionBootstrapper>
      <Toaster position="bottom-right" richColors closeButton />
    </QueryClientProvider>
  );
}
