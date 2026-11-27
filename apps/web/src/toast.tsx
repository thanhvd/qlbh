import { Alert, Button, Snackbar } from '@mui/material';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';

interface Toast {
  message: string;
  severity?: 'success' | 'error' | 'info' | 'warning';
  action?: { label: string; onClick: () => void };
}

const Ctx = createContext<(t: Toast | string) => void>(() => {});

/** Thông báo nhỏ, có nút Hoàn tác khi cần. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null);
  const show = useCallback((t: Toast | string) => {
    setToast({ ...(typeof t === 'string' ? { message: t } : t), key: Date.now() });
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <Snackbar
        key={toast?.key}
        open={!!toast}
        autoHideDuration={toast?.action ? 6000 : 3500}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 72, md: 24 } }}
      >
        <Alert
          severity={toast?.severity ?? 'success'}
          variant="filled"
          sx={{ width: '100%', alignItems: 'center' }}
          action={
            toast?.action && (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  toast.action!.onClick();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </Button>
            )
          }
        >
          {toast?.message}
        </Alert>
      </Snackbar>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
