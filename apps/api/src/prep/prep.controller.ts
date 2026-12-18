import { Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrepView, productKey, ShoppingView } from '@qlbh/shared';
import { IsBoolean, IsInt } from 'class-validator';
import { Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { PrismaService, toDate } from '../common/prisma.service';
import { ConfigModule, SettingsService } from '../config/config.controller';
import { InventoryModule } from '../inventory/inventory.controller';
import { InventoryService } from '../inventory/inventory.service';
import { RecipesModule } from '../recipes/recipes.controller';
import { RecipesService } from '../recipes/recipes.service';

export class PrepCheckDto {
  @IsInt() productId: number;
  @IsBoolean() checked: boolean;
}

@ApiTags('prep')
@Roles('admin', 'entry')
@Controller('prep')
export class PrepController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private events: EventsGateway,
    private recipes: RecipesService,
    private inventory: InventoryService,
  ) {}

  /** Tổng theo món, theo từng ca thực tế có đơn, và tóm tắt ngày. */
  @Get(':date')
  async get(@Param('date') date: string): Promise<PrepView> {
    const d = toDate(date);
    const [orders, checks, st] = await Promise.all([
      this.prisma.order.findMany({
        where: { date: d, deletedAt: null, deliveryStatus: { not: 'cancelled' } },
        include: { items: { include: { product: true } } },
      }),
      this.prisma.prepCheck.findMany({ where: { date: d } }),
      this.settings.dispatchSettings(),
    ]);
    const slots = [...new Set(orders.map((o) => o.slotMinutes))].sort((a, b) => (a ?? 9999) - (b ?? 9999));
    const products = new Map<number, PrepView['products'][number] & { orderIds: Set<number> }>();
    // ponytail: gom theo món với tên/đơn vị hiện tại; món đổi đơn vị giữa chừng sẽ cộng lẫn (vd kg với lạng) — gom theo (productId, i.unit) nếu gặp.
    for (const o of orders) {
      for (const i of o.items) {
        let p = products.get(i.productId);
        if (!p) {
          p = {
            productId: i.productId,
            name: i.product.name,
            unit: i.product.unit,
            qty: 0,
            orders: 0,
            revenue: 0,
            bySlot: {},
            checked: checks.some((c) => c.productId === i.productId),
            stock: null,
            toMake: 0,
            orderIds: new Set(),
          };
          products.set(i.productId, p);
        }
        const q = Number(i.qty);
        const key = o.slotMinutes == null ? 'none' : String(o.slotMinutes);
        p.qty += q;
        p.revenue += i.amount;
        p.bySlot[key] = (p.bySlot[key] ?? 0) + q;
        p.orderIds.add(o.id);
      }
    }
    const stock = await this.inventory.availableFor(date, [...products.keys()]);
    for (const p of products.values()) {
      p.stock = stock.get(p.productId) ?? null;
      p.toMake = Math.max(0, Math.round((p.qty - (p.stock ?? 0)) * 1000) / 1000);
    }
    const byLocation: Record<string, number> = {};
    for (const o of orders) byLocation[o.locationCode ?? '—'] = (byLocation[o.locationCode ?? '—'] ?? 0) + 1;
    return {
      date,
      slots,
      mergeWindow: st.mergeWindow,
      products: [...products.values()]
        .map(({ orderIds, ...p }) => ({ ...p, orders: orderIds.size }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
      summary: {
        orders: orders.length,
        revenue: orders.reduce((s, o) => s + o.total, 0),
        profit: orders.reduce((s, o) => s + o.profit, 0),
        byLocation,
        unslotted: orders.filter((o) => o.slotMinutes == null).length,
      },
    };
  }

  /** Danh sách đi chợ: tổng món của ngày (cùng điều kiện với tổng theo món) bung xuống nguyên liệu thô. */
  @Get(':date/shopping')
  async shopping(@Param('date') date: string): Promise<ShoppingView> {
    const sums = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      where: { order: { date: toDate(date), deletedAt: null, deliveryStatus: { not: 'cancelled' } } },
      _sum: { qty: true },
    });
    const products = await this.prisma.product.findMany({ where: { id: { in: sums.map((x) => x.productId) } } });
    const demands = sums.map((x) => {
      const p = products.find((y) => y.id === x.productId)!;
      return { key: productKey(p.id), name: p.name, unit: p.unit, qty: Number(x._sum.qty ?? 0) };
    });
    return this.recipes.shopping(date, demands);
  }

  @Post(':date/check')
  async check(@Param('date') date: string, @Body() dto: PrepCheckDto) {
    const key = { date: toDate(date), productId: dto.productId };
    if (dto.checked) await this.prisma.prepCheck.upsert({ where: { date_productId: key }, create: key, update: {} });
    else await this.prisma.prepCheck.deleteMany({ where: key });
    this.events.emit('orders', date);
    return { ok: true };
  }
}

@Module({ imports: [ConfigModule, RecipesModule, InventoryModule], controllers: [PrepController] })
export class PrepModule {}
