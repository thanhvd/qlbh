import AssessmentIcon from '@mui/icons-material/Assessment';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import GroupIcon from '@mui/icons-material/Group';
import InventoryIcon from '@mui/icons-material/Inventory2';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import MoneyIcon from '@mui/icons-material/Payments';
import ReceiptIcon from '@mui/icons-material/ReceiptLong';
import RouteIcon from '@mui/icons-material/Route';
import SettingsIcon from '@mui/icons-material/Settings';
import UploadIcon from '@mui/icons-material/UploadFile';
import ChecklistIcon from '@mui/icons-material/Checklist';
import RecipeIcon from '@mui/icons-material/MenuBook';
import StockIcon from '@mui/icons-material/Kitchen';
import {
  Alert,
  AppBar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  CircularProgress,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import type { Role } from '@qlbh/shared';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { api, can, useMe, useRealtime } from './api';
import { DebtsPage } from './pages/Debts';
import { DispatchPage } from './pages/Dispatch';
import { LoginPage } from './pages/Login';
import { MyRoutePage } from './pages/MyRoute';
import { OrdersPage } from './pages/Orders';
import { PrepPage } from './pages/Prep';

// Trang ít dùng (DataGrid nặng) tải khi mở, để màn nhập đơn mở nhanh trên 4G.
const CustomersPage = lazy(() => import('./pages/Customers').then((m) => ({ default: m.CustomersPage })));
const ImportPage = lazy(() => import('./pages/Import').then((m) => ({ default: m.ImportPage })));
const ProductsPage = lazy(() => import('./pages/Products').then((m) => ({ default: m.ProductsPage })));
const RecipesPage = lazy(() => import('./pages/Recipes').then((m) => ({ default: m.RecipesPage })));
const ReportsPage = lazy(() => import('./pages/Reports').then((m) => ({ default: m.ReportsPage })));
const StockPage = lazy(() => import('./pages/Stock').then((m) => ({ default: m.StockPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));

interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  roles: Role[];
  element: ReactNode;
  bottom?: boolean;
}

const NAV: NavItem[] = [
  { path: '/orders', label: 'Sổ đơn', icon: <ReceiptIcon />, roles: ['entry'], element: <OrdersPage />, bottom: true },
  { path: '/prep', label: 'Soạn hàng', icon: <ChecklistIcon />, roles: ['entry'], element: <PrepPage />, bottom: true },
  { path: '/dispatch', label: 'Xếp ship', icon: <LocalShippingIcon />, roles: ['entry'], element: <DispatchPage />, bottom: true },
  { path: '/route', label: 'Tuyến của tôi', icon: <RouteIcon />, roles: ['shipper'], element: <MyRoutePage />, bottom: true },
  { path: '/debts', label: 'Thu nợ', icon: <MoneyIcon />, roles: ['entry'], element: <DebtsPage />, bottom: true },
  { path: '/reports', label: 'Báo cáo', icon: <AssessmentIcon />, roles: ['admin'], element: <ReportsPage /> },
  { path: '/products', label: 'Món & bảng giá', icon: <InventoryIcon />, roles: ['entry'], element: <ProductsPage /> },
  { path: '/stock', label: 'Kho', icon: <StockIcon />, roles: ['entry'], element: <StockPage /> },
  { path: '/recipes', label: 'Công thức', icon: <RecipeIcon />, roles: ['entry'], element: <RecipesPage /> },
  { path: '/customers', label: 'Khách hàng', icon: <GroupIcon />, roles: ['entry'], element: <CustomersPage /> },
  { path: '/settings', label: 'Cấu hình', icon: <SettingsIcon />, roles: ['admin'], element: <SettingsPage /> },
  { path: '/import', label: 'Nhập từ Google Sheet', icon: <UploadIcon />, roles: ['admin'], element: <ImportPage /> },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function App() {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const loc = useLocation();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const [open, setOpen] = useState(false);
  const online = useOnline();
  useRealtime(!!me);

  if (isLoading) return <CircularProgress sx={{ m: 'auto', display: 'block', mt: 10 }} />;
  if (!me) return <LoginPage />;

  const items = NAV.filter((n) => can(me, ...n.roles));
  const bottom = items.filter((n) => n.bottom).slice(0, 5);
  const current = items.find((n) => loc.pathname.startsWith(n.path));
  const home = items[0]?.path ?? '/route';

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    qc.clear();
    qc.setQueryData(['me'], null);
  };

  const menu = (
    <Box sx={{ width: 250 }} role="navigation">
      {/* Desktop: AppBar đè lên đầu Drawer, chừa chỗ để logo không bị che. */}
      {desktop && <Toolbar variant="dense" />}
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}>
        <Box component="img" src="/logo.png" alt="Phượng Tiểu Nhị" sx={{ width: 120, height: 120 }} />
      </Box>
      <List>
        {items.map((n) => (
          <ListItemButton
            key={n.path}
            selected={current?.path === n.path}
            onClick={() => {
              nav(n.path + loc.search);
              setOpen(false);
            }}
          >
            <ListItemIcon>{n.icon}</ListItemIcon>
            <ListItemText primary={n.label} />
          </ListItemButton>
        ))}
        <ListItemButton onClick={logout}>
          <ListItemIcon>
            <LogoutIcon />
          </ListItemIcon>
          <ListItemText primary="Đăng xuất" secondary={me.name} />
        </ListItemButton>
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }} className="no-print">
        <Toolbar variant="dense">
          {!desktop && (
            <IconButton color="inherit" edge="start" onClick={() => setOpen(true)} aria-label="Menu">
              <MenuIcon />
            </IconButton>
          )}
          <Box component="img" src="/mascot.png" alt="" sx={{ width: 32, height: 32, borderRadius: '50%', mr: 1 }} />
          <Typography variant="h6" sx={{ flex: 1, fontSize: 18, fontWeight: 700 }} noWrap>
            {current?.label ?? 'Đơn Phượng Tiểu Nhị'}
          </Typography>
          <Typography variant="body2">{me.name}</Typography>
        </Toolbar>
      </AppBar>
      <Drawer
        variant={desktop ? 'permanent' : 'temporary'}
        open={desktop || open}
        onClose={() => setOpen(false)}
        className="no-print"
        sx={{ width: desktop ? 250 : undefined, '& .MuiDrawer-paper': { width: 250 } }}
      >
        {menu}
      </Drawer>
      <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 1.5, md: 3 }, pt: { xs: 8, md: 9 }, pb: { xs: 10, md: 3 } }}>
        {!online && (
          <Alert severity="warning" icon={<CloudOffIcon />} sx={{ mb: 1.5 }}>
            Mất mạng. Dữ liệu đang nhập vẫn giữ trên máy, bấm Lưu lại khi có mạng.
          </Alert>
        )}
        <Suspense fallback={<CircularProgress sx={{ display: 'block', mx: 'auto', mt: 4 }} />}>
          <Routes>
            {items.map((n) => (
              <Route key={n.path} path={n.path} element={n.element} />
            ))}
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
      </Box>
      {!desktop && bottom.length > 1 && (
        <Paper sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1100 }} elevation={8} className="no-print">
          <BottomNavigation showLabels value={current?.path ?? false} onChange={(_, v) => nav(v + loc.search)}>
            {bottom.map((n) => (
              <BottomNavigationAction key={n.path} value={n.path} label={n.label} icon={n.icon} sx={{ minWidth: 0, px: 0.5 }} />
            ))}
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
