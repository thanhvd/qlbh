import { Body, Controller, Delete, Get, Module, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { DATE_RE } from '../common/prisma.service';
import { RecipesService } from './recipes.service';

export class CreateIngredientDto {
  @IsString() @MinLength(1) name: string;
  @IsString() @MinLength(1) unit: string;
  @IsOptional() @IsIn(['raw', 'semi']) kind?: 'raw' | 'semi';
  @IsOptional() @IsString() note?: string | null;
}

export class UpdateIngredientDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() @MinLength(1) unit?: string;
  @IsOptional() @IsString() note?: string | null;
  /** Hạn dùng mặc định (ngày); null để bỏ. */
  @IsOptional() @IsInt() @Min(0) shelfLifeDays?: number | null;
}

export class IngredientPriceDto {
  @IsOptional() @Matches(DATE_RE, { message: 'Ngày cần dạng YYYY-MM-DD' }) effectiveFrom?: string;
  @IsInt() unitCost: number;
}

class RecipeLineDto {
  @IsInt() ingredientId: number;
  @IsNumber() qty: number;
}

export class RecipeDto {
  @IsNumber() yieldQty: number;
  @IsOptional() @IsString() prepNote?: string | null;
  @IsOptional() @IsString() processNote?: string | null;
  @IsOptional() @IsString() cookNote?: string | null;
  @IsArray() @ArrayMinSize(1, { message: 'Công thức cần ít nhất một nguyên liệu' }) @ValidateNested({ each: true }) @Type(() => RecipeLineDto)
  lines: RecipeLineDto[];
}

@ApiTags('recipes')
@Roles('admin', 'entry')
@Controller('ingredients')
export class IngredientsController {
  constructor(private svc: RecipesService) {}

  @Get()
  list(@Query('date') date?: string) {
    return this.svc.listIngredients(date || undefined);
  }

  @Roles('admin')
  @Delete('prices/:priceId')
  deletePrice(@Param('priceId', ParseIntPipe) priceId: number, @CurrentUser() u: AuthUser) {
    return this.svc.deletePrice(priceId, u.id);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.svc.ingredientDetail(id);
  }

  @Roles('admin')
  @Post()
  create(@Body() dto: CreateIngredientDto, @CurrentUser() u: AuthUser) {
    return this.svc.createIngredient(dto, u.id);
  }

  @Roles('admin')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateIngredientDto, @CurrentUser() u: AuthUser) {
    return this.svc.updateIngredient(id, dto, u.id);
  }

  @Roles('admin')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() u: AuthUser) {
    return this.svc.deleteIngredient(id, u.id);
  }

  @Roles('admin')
  @Post(':id/prices')
  addPrice(@Param('id', ParseIntPipe) id: number, @Body() dto: IngredientPriceDto, @CurrentUser() u: AuthUser) {
    return this.svc.addPrice(id, dto, u.id);
  }

  @Get(':id/recipe')
  recipe(@Param('id', ParseIntPipe) id: number, @Query('date') date?: string) {
    return this.svc.getRecipe({ kind: 'ingredient', id }, date || undefined);
  }

  @Roles('admin')
  @Put(':id/recipe')
  saveRecipe(@Param('id', ParseIntPipe) id: number, @Body() dto: RecipeDto, @CurrentUser() u: AuthUser) {
    return this.svc.saveRecipe({ kind: 'ingredient', id }, dto, u.id);
  }

  @Roles('admin')
  @Delete(':id/recipe')
  deleteRecipe(@Param('id', ParseIntPipe) id: number, @CurrentUser() u: AuthUser) {
    return this.svc.deleteRecipe({ kind: 'ingredient', id }, u.id);
  }
}

/** Công thức của món: `/products/:id/recipe` (cùng tiền tố với catalog). */
@ApiTags('recipes')
@Roles('admin', 'entry')
@Controller('products')
export class ProductRecipeController {
  constructor(private svc: RecipesService) {}

  @Get(':id/recipe')
  recipe(@Param('id', ParseIntPipe) id: number, @Query('date') date?: string) {
    return this.svc.getRecipe({ kind: 'product', id }, date || undefined);
  }

  @Roles('admin')
  @Put(':id/recipe')
  saveRecipe(@Param('id', ParseIntPipe) id: number, @Body() dto: RecipeDto, @CurrentUser() u: AuthUser) {
    return this.svc.saveRecipe({ kind: 'product', id }, dto, u.id);
  }

  @Roles('admin')
  @Delete(':id/recipe')
  deleteRecipe(@Param('id', ParseIntPipe) id: number, @CurrentUser() u: AuthUser) {
    return this.svc.deleteRecipe({ kind: 'product', id }, u.id);
  }
}

@Module({ controllers: [IngredientsController, ProductRecipeController], providers: [RecipesService], exports: [RecipesService] })
export class RecipesModule {}
