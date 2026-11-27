import { Global, Injectable, Module } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

const json = (v: unknown) => (v == null ? Prisma.DbNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  log(
    userId: number | undefined,
    entity: string,
    entityId: string | number,
    action: string,
    before?: unknown,
    after?: unknown,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    return tx.auditLog.create({
      data: { userId, entity, entityId: String(entityId), action, before: json(before), after: json(after) },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
