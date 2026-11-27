import { Global, Injectable, Module, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }
}

/** "2026-11-20" ↔ Date UTC 00:00 cho cột @db.Date. */
export const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
export const isoDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
