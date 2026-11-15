import { Controller, Get, Header, HttpStatus } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type CatalogResponse, catalogResponseSchema } from '@bloom-builder/shared';
import { ApiZodResponse } from '../common/zod-openapi';
import { CatalogService } from './catalog.service';

@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** Public. Active flowers (with sellable stock + soldOut), active options, active delivery fees. */
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiZodResponse(HttpStatus.OK, catalogResponseSchema)
  get(): Promise<CatalogResponse> {
    return this.catalog.getCatalog();
  }
}
