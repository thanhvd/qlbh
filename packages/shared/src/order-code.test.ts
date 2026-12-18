import { describe, expect, it } from 'vitest';
import { formatOrderCode, matches, parseOrderCode } from './index';

describe('mã đơn', () => {
  it('format', () => {
    expect(formatOrderCode('2026-12-11', 3)).toBe('PTN-261211-0003');
    expect(formatOrderCode('2026-12-11', 12345)).toBe('PTN-261211-12345');
  });
  it('parse', () => {
    expect(parseOrderCode('PTN-261211-0003')).toEqual({ date: '2026-12-11', n: 3 });
    expect(parseOrderCode(' ptn-261021-0002 ')).toEqual({ date: '2026-10-21', n: 2 });
    expect(parseOrderCode('PTN-2612-2')).toBeNull();
    expect(parseOrderCode('PTN-261311-0001')).toBeNull();
    expect(parseOrderCode('PTN-261211-0000')).toBeNull();
    expect(parseOrderCode('')).toBeNull();
  });
  it('ô tìm khớp đủ mã hoặc một phần mã', () => {
    const text = 'Lan H2 2404 PTN-261211-0003';
    for (const q of ['ptn-261211-0003', '0003', '261211-0003']) expect(matches(text, q)).toBe(true);
    expect(matches(text, '0004')).toBe(false);
  });
});
