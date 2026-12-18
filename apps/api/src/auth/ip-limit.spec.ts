import { ipBlockedMinutes, recordIpFail } from './auth.controller';

const fail = (ip: string, times: number, now: number) => {
  for (let i = 0; i < times; i++) recordIpFail(ip, now);
};

it('IP sai 20 lần trong 15 phút bị chặn tới hết cửa sổ, N làm tròn lên', () => {
  const t0 = 1_000_000;
  fail('1.1.1.1', 19, t0);
  expect(ipBlockedMinutes('1.1.1.1', t0)).toBe(0);
  recordIpFail('1.1.1.1', t0 + 10 * 60_000);
  expect(ipBlockedMinutes('1.1.1.1', t0 + 10 * 60_000)).toBe(5);
  expect(ipBlockedMinutes('1.1.1.1', t0 + 10 * 60_000 + 1)).toBe(5);
});

it('IP khác không bị ảnh hưởng', () => {
  fail('2.2.2.2', 25, 0);
  expect(ipBlockedMinutes('2.2.2.2', 0)).toBe(15);
  expect(ipBlockedMinutes('3.3.3.3', 0)).toBe(0);
});

it('hết cửa sổ thì được thử lại và đếm lại từ 0', () => {
  fail('4.4.4.4', 20, 0);
  const later = 15 * 60_000;
  expect(ipBlockedMinutes('4.4.4.4', later)).toBe(0);
  fail('4.4.4.4', 19, later);
  expect(ipBlockedMinutes('4.4.4.4', later)).toBe(0);
  recordIpFail('4.4.4.4', later);
  expect(ipBlockedMinutes('4.4.4.4', later)).toBe(15);
});
