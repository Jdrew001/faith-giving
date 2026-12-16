import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { LedgerScope } from '@faith-giving/faith-giving.model';
import { Response } from 'express';
import { ledgerCsv, exportName } from './ledger-csv';
import { AdminGuard, AdminRequest } from './admin-auth.controller';
import { LedgerService } from './ledger.service';

@Controller('admin/donations')
@UseGuards(AdminGuard)
export class LedgerController {
  constructor(private ledger: LedgerService) {}

  @Get()
  page(@Query() scope: Partial<LedgerScope>, @Query('page') page?: string) {
    return this.ledger.page(scope, page);
  }

  @Get('export')
  async download(
    @Query() scope: Partial<LedgerScope>,
    @Req() request: AdminRequest,
    @Res() res: Response
  ) {
    const rows = await this.ledger.exportRows(scope, request.adminId);
    if (!rows.length) return res.status(204).end();
    return res.attachment(exportName()).type('text/csv').send(ledgerCsv(rows));
  }
}
