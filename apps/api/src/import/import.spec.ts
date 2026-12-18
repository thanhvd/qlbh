// Nhập sheet trên DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { ImportController } from './import.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;

const DATES = ['2098-03-05', '2098-03-06', '2098-03-12'].map((d) => new Date(`${d}T00:00:00Z`));
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

const PRICES = ['Tên món,Giá bán,Lãi,Áp dụng từ ngày', 'Zimport cánh,20000,5000,01/03/2098', 'Zimport cánh,30000,6000,10/03/2098'].join('\n');
const HEAD = 'Ngày,Ca,Khách hàng,Tòa,Phòng,Món,SL,ĐVT,Đơn giá,Lãi/ĐVT,± Điều chỉnh (đ),Thành tiền,Lãi,Giờ giao / Ghi chú,Đã giao,Đã thu tiền,Thu nợ,Mã đơn';
const ledger = (note: string) =>
  [
    HEAD,
    `05/03/2098,,Zimport An,,,Zimport cánh,1,,20000,5000,,20000,5000,${note},TRUE,FALSE,,`,
    `06/03/2098,,Zimport Bình,,,Zimport cánh,2,,20000,5000,,40000,10000,${note},TRUE,FALSE,,`,
    `06/03/2098,,Zimport Chi,,,Zimport cánh,1,,20000,5000,,20000,5000,${note},TRUE,FALSE,,`,
    `12/03/2098,,Zimport Dung,,,Zimport cánh,1,,30000,6000,,30000,6000,${note},TRUE,FALSE,,`,
  ].join('\n');
const DECISIONS = JSON.stringify({
  productMap: [
    { sourceName: 'Zimport cánh', baseName: 'Zimport món A', tier: 'retail', effectiveFrom: '2098-03-01' },
    { sourceName: 'Zimport cánh', baseName: 'Zimport món B', tier: 'retail', effectiveFrom: '2098-03-10' },
  ],
  expectedTotalOwing: 0,
});

db('nhập Google Sheet (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const svc = new OrdersService(prisma, audit, events, {} as never);
  const ctl = new ImportController(prisma, audit, events, svc);
  const files = (orders: string) =>
    ({ prices: [{ buffer: Buffer.from(PRICES), originalname: 'gia.csv' }], orders: [{ buffer: Buffer.from(orders), originalname: 'so-don.csv' }] }) as never;
  const commit = (orders: string) => ctl.commit(files(orders), { dateFormat: 'dmy', decisions: DECISIONS }, user);
  const byName = async () =>
    Object.fromEntries(
      (
        await prisma.order.findMany({
          where: { date: { in: DATES }, importKey: { not: null } },
          include: { customer: true, items: { include: { product: true } }, reminders: true },
        })
      ).map((o) => [o.customer.name, o]),
    );

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { date: { in: DATES } } });
    await prisma.orderCodeCounter.deleteMany({ where: { date: { in: DATES } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'Zimport' } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'Zimport' } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('ghép món theo ngày áp dụng (#7); nhập lại giữ đơn sửa/xoá trong app (#1); đối chiếu bỏ đơn nhập tay (#9); đếm giá (#10)', async () => {
    const r1 = await commit(ledger('lần 1'));
    expect(r1).toMatchObject({ products: 2, prices: 2, pricesUpdated: 0, orders: 4, kept: 0 });
    let o = await byName();
    // #7: cùng tên sheet, 2 dòng giá ghép vào 2 món gốc → dòng đơn theo ngày đơn.
    expect(o['Zimport An'].items[0].product.name).toBe('Zimport món A');
    expect(o['Zimport An'].items[0].productName).toBe('Zimport món A');
    expect(o['Zimport Dung'].items[0].product.name).toBe('Zimport món B');
    const owing1 = r1.reconciliation.owing!.actual;

    // Trong app: An thu tiền + nhắc nợ, Bình bị xoá; Chi không đổi. Thêm đơn nhập tay cùng ngày, còn nợ.
    const an = o['Zimport An'];
    await svc.remind([an.id], 1, user, 'zalo', 'nhắc');
    await svc.setStatus(an.id, { paid: true, paymentMethod: 'cash' } as never, user);
    await svc.remove(o['Zimport Bình'].id, user);
    const manual = await svc.create({ date: '2098-03-05', customerId: an.customerId, items: [{ productId: an.items[0].productId, qty: 3 }] }, user);
    await svc.setStatus(manual.id, { deliveryStatus: 'delivered' }, user);

    const r2 = await commit(ledger('lần 2'));
    o = await byName();
    // #1: đơn sửa trong app giữ nguyên (đã thu, lần nhắc app còn), đơn xoá không sống lại; đơn không sửa nhận dữ liệu sheet mới.
    expect(r2).toMatchObject({ prices: 0, pricesUpdated: 0, orders: 2, kept: 2 });
    expect(r2.keptOrders.map((w) => w.message)).toEqual([
      expect.stringMatching(/^Đơn PTN-980305-\d{4} đã sửa trong app sau lần nhập trước/),
      expect.stringMatching(/^Đơn PTN-980306-\d{4} đã xoá trong app/),
    ]);
    expect(o['Zimport An']).toMatchObject({ paid: true, note: 'lần 1' });
    expect(o['Zimport An'].reminders.map((x) => x.channel)).toEqual(['zalo']);
    expect(o['Zimport Bình'].deletedAt).not.toBeNull();
    expect(o['Zimport Chi'].note).toBe('lần 2');
    // #9: đơn nhập tay cùng ngày không làm lệch đối chiếu ngày lẫn tổng nợ.
    expect(r2.reconciliation.days.find((d) => d.date === '2098-03-05')).toMatchObject({ diff: 0, profitDiff: 0 });
    expect(r2.reconciliation.days.find((d) => d.date === '2098-03-06')).toMatchObject({ diff: -40000 }); // đơn Bình đã xoá trong app
    expect(r2.reconciliation.owing!.actual).toBe(owing1 - 60000); // An đã thu, Bình đã xoá; đơn nhập tay 60.000đ không tính
  });
});
