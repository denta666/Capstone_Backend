import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '../common/decorators';
import { GUIDES } from './guides.data';

@Controller('guides')
export class GuidesController {
  @Public()
  @Get()
  list() {
    return GUIDES;
  }

  @Public()
  @Get(':id')
  one(@Param('id') id: string) {
    return GUIDES.find((guide) => guide.id === id) ?? null;
  }
}
