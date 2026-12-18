import { Alert, Box, Button, Paper, Stack, TextField } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { api, errMsg } from '../api';

export function LoginPage() {
  const qc = useQueryClient();
  const [phone, setPhone] = useState(localStorageGet('lastPhone'));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', { body: { phone, pin } });
      localStorageSet('lastPhone', phone);
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper component="form" onSubmit={submit} sx={{ p: 3, width: '100%', maxWidth: 360 }}>
        <Stack spacing={2}>
          <Box component="img" src="/logo.png" alt="Phượng Tiểu Nhị" sx={{ width: 160, height: 160, alignSelf: 'center' }} />
          <TextField label="Số điện thoại" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="username" required />
          <TextField
            label="Mã PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            required
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={busy || pin.length < 4}>
            Đăng nhập
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}

function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
}
function localStorageSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* chế độ riêng tư */
  }
}
