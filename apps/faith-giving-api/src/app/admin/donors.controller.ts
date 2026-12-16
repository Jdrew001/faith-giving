import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from './admin-auth.controller';
import { DonorsService } from './donors.service';

@Controller('admin/donors')
@UseGuards(AdminGuard)
export class DonorsController {
  constructor(private donors: DonorsService) {}

  @Get()
  page(@Query('search') search?: string, @Query('page') page?: string) {
    return this.donors.page(search, page);
  }

  @Get(':id')
  profile(@Param('id') id: string) {
    return this.donors.profile(id);
  }
}
