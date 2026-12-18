import { BadRequestException, Controller, Get, Module, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BillData, buildBills } from '@qlbh/shared';
import { createHash } from 'crypto';
import type { Response } from 'express';
import { Roles } from '../common/auth';
import { PrismaService, toDate } from '../common/prisma.service';
import { ConfigModule, SettingsService } from '../config/config.controller';
import { billQrPayload, renderBillsPdf } from './bill.pdf';

/** sha256 các trường in trên bill — đổi trạng thái giao/thu không đổi hash. */
export const billHash = (b: BillData) => createHash('sha256').update(JSON.stringify(b)).digest('hex');

@ApiTags('prep')
@Roles('admin', 'entry')
@Controller('prep')
export class BillController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  /** PDF bill giao hàng của ngày; only=changed: chỉ đơn chưa in hoặc nội dung khác lần in trước. */
  @Get(':date/bills.pdf')
  async pdf(@Param('date') date: string, @Res({ passthrough: true }) res: Response, @Query('only') only?: string) {
    const { pdf } = await this.print(date, only === 'changed');
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="bill-${date}${only === 'changed' ? '-moi' : ''}.pdf"` });
    return new StreamableFile(pdf);
  }

  async print(date: string, changedOnly: boolean) {
    const d = toDate(date);
    const [orders, plan, shippers, shopName, bank] = await Promise.all([
      this.prisma.order.findMany({
        where: { date: d, deletedAt: null, deliveryStatus: { not: 'cancelled' } },
        include: { customer: true, items: { include: { product: true }, orderBy: { id: 'asc' } } },
      }),
      this.prisma.dispatchPlan.findUnique({ where: { date: d }, include: { stops: true } }),
      this.prisma.shipper.findMany(),
      this.settings.shopName(),
      this.settings.bank(),
    ]);
    if (!orders.length) throw new BadRequestException('Ngày này chưa có đơn');
    let bills = buildBills({
      orders: orders.map((o) => ({ ...o, customerName: o.customer.name, items: o.items.map((i) => ({ name: i.product.name, qty: Number(i.qty) })) })),
      stops: plan?.stops,
      shippers,
    });
    const hash = new Map(bills.map((b) => [b.orderId, billHash(b)]));
    if (changedOnly) {
      const printed = new Map((await this.prisma.billPrint.findMany({ where: { orderId: { in: [...hash.keys()] } } })).map((p) => [p.orderId, p.hash]));
      bills = bills.filter((b) => printed.get(b.orderId) !== hash.get(b.orderId));
      if (!bills.length) throw new BadRequestException('Không có đơn mới hoặc đã sửa từ lần in trước');
    }
    const byId = new Map(orders.map((o) => [o.id, o]));
    const pdf = await renderBillsPdf(
      bills.map((b) => {
        const o = byId.get(b.orderId)!;
        return { ...b, qr: bank ? billQrPayload(bank, { ...o, customerName: o.customer.name }) : undefined };
      }),
      shopName,
      { bank },
    );
    const printedAt = new Date();
    await this.prisma.$transaction(
      bills.map((b) => {
        const data = { hash: hash.get(b.orderId)!, printedAt };
        return this.prisma.billPrint.upsert({ where: { orderId: b.orderId }, create: { orderId: b.orderId, ...data }, update: data });
      }),
    );
    return { pdf, bills };
  }
}

@Module({ imports: [ConfigModule], controllers: [BillController] })
export class BillModule {}
