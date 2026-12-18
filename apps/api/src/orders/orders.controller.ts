import { Body, Controller, Delete, Get, Module, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { DeliveryStatus } from '@qlbh/shared';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { DATE_RE } from '../common/prisma.service';
import { ConfigModule } from '../config/config.controller';
import { OrderInput, OrdersService } from './orders.service';

class ItemDto {
  @IsInt() productId: number;
  @IsNumber() @Min(0.001) qty: number;
}

class NewCustomerDto {
  @IsString() name: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() locationCode?: string;
  @IsOptional() @IsString() room?: string;
}

export class OrderDto implements OrderInput {
  @Matches(DATE_RE, { message: 'Ngày cần dạng YYYY-MM-DD' }) date: string;
  @IsOptional() @IsInt() slotMinutes?: number | null;
  @IsOptional() @IsInt() customerId?: number;
  @IsOptional() @ValidateNested() @Type(() => NewCustomerDto) newCustomer?: NewCustomerDto;
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsInt() adjustment?: number;
  @IsOptional() @IsString() adjustmentReason?: string | null;
  @IsOptional() @IsBoolean() pickup?: boolean;
  @IsArray() @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
  @IsOptional() @IsInt() version?: number;
}

export class StatusDto {
  @IsOptional() @IsIn(['pending', 'delivered', 'cancelled']) deliveryStatus?: DeliveryStatus;
  @IsOptional() @IsBoolean() paid?: boolean;
  @IsOptional() @IsIn(['cash', 'transfer']) paymentMethod?: 'cash' | 'transfer';
  @IsOptional() @IsString() debtNote?: string | null;
}

export class DuplicateDto {
  @Matches(DATE_RE, { message: 'Ngày cần dạng YYYY-MM-DD' }) date: string;
}

export class OrderIdsDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) orderIds: number[];
}

export class RemindDto extends OrderIdsDto {
  /** +1 nhắc thêm, -1 bấm nhầm. */
  @IsIn([1, -1]) delta: number;
}

export class PayDto extends OrderIdsDto {
  @IsBoolean() paid: boolean;
  @IsOptional() @IsIn(['cash', 'transfer']) paymentMethod?: 'cash' | 'transfer';
}

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private svc: OrdersService) {}

  @Roles('admin', 'entry')
  @Get()
  list(@Query('date') date: string) {
    return this.svc.listDay(date);
  }

  @Roles('admin', 'entry')
  @Get('summary')
  summary(@Query('date') date: string) {
    return this.svc.daySummary(date);
  }

  @Roles('admin', 'entry')
  @Get(':id')
  one(@Param('id', ParseIntPipe) id: number) {
    return this.svc.one(id);
  }

  @Roles('admin', 'entry')
  @Post()
  create(@Body() dto: OrderDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }

  @Roles('admin', 'entry')
  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: OrderDto, @CurrentUser() u: AuthUser) {
    return this.svc.update(id, dto, u);
  }

  /** Người ship cũng gọi được (chỉ đơn trong tuyến của mình). */
  @Patch(':id/status')
  status(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto, @CurrentUser() u: AuthUser) {
    return this.svc.setStatus(id, dto, u);
  }

  @Roles('admin', 'entry')
  @Post(':id/duplicate')
  duplicate(@Param('id', ParseIntPipe) id: number, @Body() dto: DuplicateDto, @CurrentUser() u: AuthUser) {
    return this.svc.duplicate(id, dto.date, u);
  }

  @Roles('admin')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() u: AuthUser) {
    return this.svc.remove(id, u);
  }
}

@ApiTags('debts')
@Roles('admin', 'entry')
@Controller('debts')
export class DebtsController {
  constructor(private svc: OrdersService) {}

  @Get()
  /** `include` = CSV `paid`, `notDelivered`; không có → chỉ đơn Còn nợ. */
  list(@Query('include') include = '', @Query('customerId') customerId?: string) {
    const inc = include.split(',');
    return this.svc.debts({ paid: inc.includes('paid'), notDelivered: inc.includes('notDelivered') }, customerId ? Number(customerId) : undefined);
  }

  @Get('summary')
  summary() {
    return this.svc.debtSummary();
  }

  @Post('remind')
  remind(@Body() dto: RemindDto, @CurrentUser() u: AuthUser) {
    return this.svc.remind(dto.orderIds, dto.delta, u);
  }

  @Post('pay')
  pay(@Body() dto: PayDto, @CurrentUser() u: AuthUser) {
    return this.svc.pay(dto.orderIds, dto.paid, dto.paymentMethod, u);
  }

  @Post('message')
  message(@Body() dto: OrderIdsDto, @CurrentUser() u: AuthUser) {
    return this.svc.debtMessage(dto.orderIds, u);
  }
}

@Module({
  imports: [ConfigModule],
  controllers: [OrdersController, DebtsController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
