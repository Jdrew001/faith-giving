import { DonorsController } from './donors.controller';
import { DonorsService } from './donors.service';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';
import { MiddlewareConsumer, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Request, Response, NextFunction } from 'express';
import { AdminAuthService, AdminVerification } from './admin-auth.service';
import { AdminAuthController, AdminGuard } from './admin-auth.controller';

@Module({
  imports: [ConfigModule],
  providers: [
    DonorsService,
    LedgerService,
    AdminAuthService,
    AdminVerification,
    AdminGuard,
  ],
  controllers: [AdminAuthController, LedgerController, DonorsController],
})
export class AdminModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.set('Cache-Control', 'private, no-store');
        next();
      })
      .forRoutes(AdminAuthController, LedgerController, DonorsController);
  }
}
