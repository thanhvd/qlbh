import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
import { createTheme, CssBaseline, ThemeProvider } from '@mui/material';
import { viVN as coreVi } from '@mui/material/locale';
import { viVN as gridVi } from '@mui/x-data-grid/locales';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { viVN as pickersVi } from '@mui/x-date-pickers/locales';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import 'dayjs/locale/vi';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { ApiError } from './api';
import { ToastProvider } from './toast';

const theme = createTheme(
  {
    // Màu đo từ logo shop (xem openspec rebrand-ptn-theme). Màu nghiệp vụ success/warning/error giữ mặc định MUI.
    palette: {
      primary: { main: '#9F0503', light: '#E11D19' },
      secondary: { main: '#F78708' },
      background: { default: '#FBF4E8', paper: '#FFFFFF' },
    },
    shape: { borderRadius: 10 },
    components: {
      // AppBar nền trắng, chữ đỏ: đỏ đặc dễ đọc nhầm thành báo lỗi/nợ; trắng + bóng để tách khỏi thân kem.
      MuiAppBar: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: ({ theme }) => ({
            backgroundColor: theme.palette.background.paper,
            color: theme.palette.primary.main,
            borderBottom: `1px solid ${theme.palette.divider}`,
            boxShadow: '0 1px 4px rgba(0, 0, 0, 0.08)',
          }),
        },
      },
      // Nút bấm ≥ 44px cho thao tác một tay.
      MuiButton: { styleOverrides: { root: { minHeight: 44, textTransform: 'none' } } },
      MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
      MuiChip: { styleOverrides: { root: { minHeight: 36 } } },
    },
  },
  coreVi,
  gridVi,
  pickersVi,
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="vi">
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ToastProvider>
        </QueryClientProvider>
      </LocalizationProvider>
    </ThemeProvider>
  </StrictMode>,
);
