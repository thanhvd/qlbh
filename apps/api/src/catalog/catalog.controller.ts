import { Body, Controller, Delete, Get, Module, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PriceTier } from '@qlbh/shared';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { DATE_RE } from '../common/prisma.service';
import { RecipesModule } from '../recipes/recipes.controller';
import { RecipesService } from '../recipes/recipes.service';
import { CatalogService } from './catalog.service';

class PriceDto {
  @IsOptional() @IsIn(['retail', 'wholesale']) tier?: PriceTier;
  @IsOptional() @Matches(DATE_RE, { message: 'Ngày cần dạng YYYY-MM-DD' }) effectiveFrom?: string;
  @IsInt() price: number;
  @IsOptional() @IsInt() profit?: number;
  @IsOptional() @IsInt() cost?: number;
}

export class CreateProductDto extends PriceDto {
  @IsString() @MinLength(1) name: string;
  @IsOptional() @IsString() group?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsBoolean() allowDecimal?: boolean;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() subUnit?: string | null;
  @IsOptional() @IsNumber() subUnitFactor?: number | null;
}

export class UpdateProductDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() group?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsBoolean() allowDecimal?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  /** Đơn vị phụ (vd "lạng") + hệ số ra đơn vị chính (0.1). Gửi null cả hai để bỏ. */
  @IsOptional() @IsString() subUnit?: string | null;
  @IsOptional() @IsNumber() subUnitFactor?: number | null;
  /** Hạn dùng mặc định (ngày); null để bỏ. */
  @IsOptional() @IsInt() @Min(0) shelfLifeDays?: number | null;
}

export class AddPriceDto extends PriceDto {
  /** Cập nhật lại các dòng đơn từ ngày áp dụng theo giá mới. */
  @IsOptional() @IsBoolean() repriceOrders?: boolean;
}

class BulkPriceItemDto {
  @IsInt() productId: number;
  @IsInt() price: number;
  @IsOptional() @IsInt() profit?: number;
  @IsOptional() @IsInt() cost?: number;
}

export class BulkPriceDto {
  @IsOptional() @IsIn(['retail', 'wholesale']) tier?: PriceTier;
  @Matches(DATE_RE, { message: 'Ngày cần dạng YYYY-MM-DD' }) effectiveFrom: string;
  @IsOptional() @IsBoolean() repriceOrders?: boolean;
  @IsArray() @ValidateNested({ each: true }) @Type(() => BulkPriceItemDto) items: BulkPriceItemDto[];
}

export class MergeDto {
  @IsInt() keepId: number;
  @IsInt() mergeId: number;
}

@ApiTags('catalog')
@Controller('products')
export class CatalogController {
  constructor(
    private svc: CatalogService,
    private recipes: RecipesService,
  ) {}

  @Get()
  list(@Query('date') date?: string, @Query('all') all?: string) {
    return this.svc.list(date || undefined, all === '1');
  }

  @Roles('admin')
  @Post('prices/bulk')
  bulkPrices(@Body() dto: BulkPriceDto, @CurrentUser() u: AuthUser) {
    return this.svc.bulkPrices(dto, u.id);
  }

  @Roles('admin')
  @Post('prices/bulk/impact')
  bulkImpact(@Body() dto: BulkPriceDto) {
    return this.svc.bulkImpact(dto);
  }

  /** Giá vốn theo công thức của mọi món có công thức: `{ [productId]: unitCost | null }`. */
  @Roles('admin')
  @Get('recipe-costs')
  recipeCosts(@Query('date') date?: string) {
    return this.recipes.productCosts(date || undefined);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.svc.detail(id);
  }

  @Roles('admin')
  @Post()
  create(@Body() dto: CreateProductDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u.id);
  }

  @Roles('admin')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto, @CurrentUser() u: AuthUser) {
    return this.svc.update(id, dto, u.id);
  }

  @Roles('admin')
  @Get(':id/reprice-impact')
  impact(@Param('id', ParseIntPipe) id: number, @Query('tier') tier: PriceTier = 'retail', @Query('from') from: string) {
    return this.svc.repriceImpact(id, tier, from);
  }

  /** Giá vốn một đơn vị theo công thức tại `date` — gợi ý khi thêm giá. */
  @Roles('admin')
  @Get(':id/recipe-cost')
  recipeCost(@Param('id', ParseIntPipe) id: number, @Query('date') date?: string) {
    return this.recipes.productCost(id, date || undefined);
  }

  @Roles('admin')
  @Post(':id/prices')
  addPrice(@Param('id', ParseIntPipe) id: number, @Body() dto: AddPriceDto, @CurrentUser() u: AuthUser) {
    return this.svc.addPrice(id, dto, u.id);
  }

  @Roles('admin')
  @Delete('prices/:priceId')
  deletePrice(@Param('priceId', ParseIntPipe) priceId: number, @CurrentUser() u: AuthUser) {
    return this.svc.deletePrice(priceId, u.id);
  }

  @Roles('admin')
  @Post('merge')
  merge(@Body() dto: MergeDto, @CurrentUser() u: AuthUser) {
    return this.svc.merge(dto.keepId, dto.mergeId, u.id);
  }
}

@Module({ imports: [RecipesModule], controllers: [CatalogController], providers: [CatalogService], exports: [CatalogService] })
export class CatalogModule {}
