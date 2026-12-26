import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, OptionalAuth, Public } from '../common/decorators';
import { PRODUCT_CATEGORIES } from '../common/enums';
import { User } from '../entities';
import { ListProductsQuery } from './dto';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Public() @Get('categories')
  categories() { return PRODUCT_CATEGORIES; }

  @Public() @Get('featured')
  featured() { return this.products.featured(); }

  @Public() @Get()
  list(@Query() q: ListProductsQuery) { return this.products.listPublic(q); }

  @OptionalAuth() @Get(':id')
  one(@Param('id') id: string, @CurrentUser() viewer?: User) { return this.products.getVisible(id, viewer); }
}
