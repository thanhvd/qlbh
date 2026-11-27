import { BadRequestException, Global, Injectable, Module, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-11-20" ↔ Date UTC 00:00 cho cột @db.Date. Sai định dạng → 400 (mọi query/path param đi qua đây). */
export const toDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  if (typeof iso !== 'string' || !DATE_RE.test(iso) || isNaN(d.getTime())) {
    throw new BadRequestException(`Ngày không hợp lệ: "${iso ?? ''}" (cần YYYY-MM-DD)`);
  }
  return d;
};
export const isoDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
