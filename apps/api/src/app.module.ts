import { Injectable, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';
import { Cron, ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.controller';
import { BillModule } from './bill/bill.controller';
import { CatalogModule } from './catalog/catalog.controller';
import { AuditModule } from './common/audit.service';
import { AuthGuard } from './common/auth';
import { EventsModule } from './common/events.gateway';
import { HideProfitInterceptor } from './common/hide-profit.interceptor';
import { PrismaModule, PrismaService } from './common/prisma.service';
import { ConfigModule } from './config/config.controller';
import { CustomersModule } from './customers/customers.controller';
import { DispatchModule } from './dispatch/dispatch.controller';
import { ImportModule } from './import/import.controller';
import { InventoryModule } from './inventory/inventory.controller';
import { OrdersModule } from './orders/orders.controller';
import { PrepModule } from './prep/prep.controller';
import { RecipesModule } from './recipes/recipes.controller';
import { ReportsModule } from './reports/reports.controller';

@Injectable()
class Tasks {
  constructor(private prisma: PrismaService) {}

  /** Dọn phiên hết hạn mỗi đêm. Số ngày nợ tính khi đọc nên không cần job. */
  @Cron('0 3 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  cleanSessions() {
    return this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }
}

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuditModule,
    EventsModule,
    AuthModule,
    ConfigModule,
    CatalogModule,
    RecipesModule,
    InventoryModule,
    CustomersModule,
    OrdersModule,
    PrepModule,
    BillModule,
    DispatchModule,
    ReportsModule,
    ImportModule,
  ],
  providers: [
    Tasks,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: HideProfitInterceptor },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
