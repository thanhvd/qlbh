// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import ExcelJS from 'exceljs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { ReportsService } from './reports.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;

const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };
const rowsOf = (ws: ExcelJS.Worksheet) => ws.getSheetValues().slice(2).map((r) => (r as unknown[]).slice(1));

db('xuất Excel danh mục (DB)', () => {
  const prisma = new PrismaService();
  const orders = new OrdersService(prisma, new AuditService(prisma), { emit() {} } as never, {} as never);
  const svc = new ReportsService(prisma, orders);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: '__test dm' } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: '__test dm' } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: '__test dm' } } });
  };

  beforeAll(async () => {
    await cleanup();
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    const p = await prisma.product.create({
      data: {
        name: '__test dm Cánh gà nướng',
        prices: {
          create: [
            { effectiveFrom: d('2026-10-01'), price: 25000, profit: 12000 },
            { effectiveFrom: d('2026-11-19'), price: 22500, profit: 11000 },
            { effectiveFrom: d('2026-11-20'), price: 1, profit: 0, deletedAt: new Date() },
          ],
        },
      },
    });
    await prisma.product.create({ data: { name: '__test dm món đã ghép', deletedAt: new Date() } });
    const c = await prisma.customer.create({ data: { name: '__test dm Chị Mi', aliases: ['C Mi', 'Mi 2404'], archived: true } });
    await prisma.customer.create({ data: { name: '__test dm khách đã gộp', deletedAt: new Date() } });
    for (const slotMinutes of [390, 390, 360]) await orders.create({ date: '2099-12-20', customerId: c.id, slotMinutes, items: [{ productId: p.id, qty: 1 }] } as never, user);
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('3 sheet; bỏ bản ghi xoá mềm; giữ khách lưu trữ; cột đúng scenario', async () => {
    const wb = await svc.dataWorkbook();
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Khách hàng', 'Món', 'Bảng giá']);
    const [kh, mon, gia] = wb.worksheets.map(rowsOf);

    const mi = kh.filter((r) => String(r[0]).startsWith('__test dm'));
    expect(mi).toHaveLength(1);
    expect(mi[0][1]).toBe('C Mi, Mi 2404');
    expect(mi[0][8]).toBe('6h30');
    expect(mi[0][11]).toBe(true);

    expect(mon.filter((r) => String(r[0]).startsWith('__test dm')).map((r) => r[0])).toEqual(['__test dm Cánh gà nướng']);

    const ga = gia.filter((r) => r[0] === '__test dm Cánh gà nướng');
    expect(ga).toHaveLength(2);
    expect(ga[1].slice(3, 8)).toEqual([22500, 11000, 11500, 0.49, '19/11/2026']);
    expect(ga[1][10]).toBe('Lẻ');
  });
});
