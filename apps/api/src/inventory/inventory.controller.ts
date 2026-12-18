import { Body, Controller, Delete, Get, Module, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { DATE_RE } from '../common/prisma.service';
import { InventoryService } from './inventory.service';

const DATE = { message: 'Ngày cần dạng YYYY-MM-DD' };

class UsageDto {
  @IsInt() ingredientId: number;
  @IsNumber() qty: number;
}

export class UpdateStockEntryDto {
  @IsOptional() @Matches(DATE_RE, DATE) date?: string;
  @IsOptional() @IsNumber() qty?: number;
  @IsOptional() @Matches(DATE_RE, DATE) mfgDate?: string;
  @IsOptional() @Matches(DATE_RE, DATE) expDate?: string | null;
  @IsOptional() @IsInt() unitCost?: number | null;
  @IsOptional() @IsIn(['expired', 'damaged', 'other']) reason?: 'expired' | 'damaged' | 'other';
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => UsageDto) usages?: UsageDto[];
}

export class CreateStockEntryDto extends UpdateStockEntryDto {
  @IsIn(['in', 'produce', 'discard', 'count']) kind: 'in' | 'produce' | 'discard' | 'count';
  @IsOptional() @IsString() key?: string;
  @IsOptional() @IsInt() lotId?: number;
  @IsOptional() @IsBoolean() all?: boolean;
}

@ApiTags('stock')
@Roles('admin', 'entry')
@Controller('stock')
export class InventoryController {
  constructor(private svc: InventoryService) {}

  @Get()
  list(@Query('date') date?: string) {
    return this.svc.list(date || undefined);
  }

  @Get('alerts')
  alerts(@Query('date') date?: string) {
    return this.svc.alerts(date || undefined);
  }

  @Get('usage-preview')
  usagePreview(@Query('key') key: string, @Query('qty') qty: string) {
    return this.svc.usagePreview(key, Number(qty));
  }

  @Get('items/:key')
  detail(@Param('key') key: string, @Query('date') date?: string) {
    return this.svc.detail(key, date || undefined);
  }

  @Post('entries')
  create(@Body() dto: CreateStockEntryDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u.id);
  }

  @Patch('entries/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStockEntryDto, @CurrentUser() u: AuthUser) {
    return this.svc.update(id, dto, u.id);
  }

  @Roles('admin')
  @Delete('entries/:id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() u: AuthUser) {
    return this.svc.remove(id, u.id);
  }
}

@Module({ controllers: [InventoryController], providers: [InventoryService], exports: [InventoryService] })
export class InventoryModule {}
