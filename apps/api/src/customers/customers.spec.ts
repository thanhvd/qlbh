// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { ValidationPipe } from '@nestjs/common';
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { CustomerDto, CustomersController } from './customers.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

it('tên khách được trim, toàn khoảng trắng thì từ chối (#25)', async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const meta = { type: 'body' as const, metatype: CustomerDto };
  expect((await pipe.transform({ name: '  Chị Lan  ' }, meta)).name).toBe('Chị Lan');
  await expect(pipe.transform({ name: '   ' }, meta)).rejects.toThrow();
  // addresses lồng qua được whitelist.
  expect((await pipe.transform({ name: 'x', addresses: [{ locationCode: 'H2', room: '1', junk: 1 }] }, meta)).addresses).toEqual([{ locationCode: 'H2', room: '1' }]);
});

db('địa chỉ phụ của khách (#36, #26, DB)', () => {
  const prisma = new PrismaService();
  const ctl = new CustomersController(prisma, new AuditService(prisma), { emit() {} } as never);
  const [A, B, C] = ['ZCUSTADDR A', 'ZCUSTADDR B', 'ZCUSTADDR C'];
  const find = async (id: number) => (await ctl.list('1')).find((c) => c.id === id);
  const addrs = (c?: { addresses: { locationCode: string; room: string | null }[] }) => c?.addresses.map((a) => `${a.locationCode}/${a.room}`);

  const cleanup = async () => {
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'ZcustAddr' } } });
    await prisma.location.deleteMany({ where: { code: { in: [A, B, C] } } });
  };
  beforeAll(async () => {
    await cleanup();
    await prisma.location.createMany({ data: [A, B, C].map((code) => ({ code, minutes: 0 })) });
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('thêm, chuẩn hoá, bỏ trùng, kiểm tra địa chỉ phụ', async () => {
    const mi = await ctl.create({ name: 'ZcustAddr Mi', locationCode: A, room: '707', addresses: [{ locationCode: 'zcustaddr b', room: '1203' }, { locationCode: A, room: '707' }, { locationCode: B, room: '1203' }] }, user);
    expect(addrs(mi)).toEqual([`${B}/1203`]);
    expect(addrs(await find(mi.id))).toEqual([`${B}/1203`]);
    expect((await find(mi.id))?.locationCode).toBe(A);

    await expect(ctl.update(mi.id, { addresses: [{ room: '1203' }] }, user)).rejects.toThrow('Địa chỉ phụ cần có tòa');
    await expect(ctl.update(mi.id, { addresses: [{ locationCode: 'ZCUSTADDR X', room: '1' }] }, user)).rejects.toThrow('chưa có trong danh sách');
    expect(addrs(await find(mi.id))).toEqual([`${B}/1203`]);

    // Không gửi addresses → giữ nguyên; gửi → thay cả danh sách.
    await ctl.update(mi.id, { note: 'x' }, user);
    expect(addrs(await find(mi.id))).toEqual([`${B}/1203`]);
    await ctl.update(mi.id, { addresses: [{ locationCode: C, room: null }] }, user);
    expect(addrs(await find(mi.id))).toEqual([`${C}/null`]);
  });

  it('ghép khách: địa chỉ mặc định + phụ của khách bị gộp thành địa chỉ phụ, bỏ trùng; nối ghi chú', async () => {
    const keep = await ctl.create({ name: 'ZcustAddr Lan', locationCode: A, room: '2404', note: 'gọi trước', addresses: [{ locationCode: B, room: '1203' }] }, user);
    const merged = await ctl.create({ name: 'ZcustAddr Lan 2', locationCode: C, room: '0805', note: 'để bảo vệ', addresses: [{ locationCode: B, room: '1203' }, { locationCode: A, room: '2404' }, { locationCode: C, room: '9' }] }, user);
    await ctl.merge({ keepId: keep.id, mergeId: merged.id }, user);
    const k = await find(keep.id);
    expect(addrs(k)).toEqual([`${B}/1203`, `${C}/0805`, `${C}/9`]);
    expect([k?.locationCode, k?.room]).toEqual([A, '2404']);
    expect(k?.note).toBe('gọi trước; để bảo vệ');
    expect(k?.aliases).toEqual(['ZcustAddr Lan 2']);
    expect(await find(merged.id)).toBeUndefined();

    // Khách giữ lại chưa có địa chỉ → lấy địa chỉ mặc định của khách bị gộp; ghi chú trùng không nối.
    const bare = await ctl.create({ name: 'ZcustAddr Trống', note: 'n' }, user);
    const other = await ctl.create({ name: 'ZcustAddr Có', locationCode: B, room: '1', note: 'n' }, user);
    await ctl.merge({ keepId: bare.id, mergeId: other.id }, user);
    const b = await find(bare.id);
    expect([b?.locationCode, b?.room, b?.note, b?.addresses]).toEqual([B, '1', 'n', []]);
  });
});
