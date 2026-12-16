import { AdminModule } from './admin/admin.module';
import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { GivingModule } from './giving/giving.module';
import { HttpModule } from '@nestjs/axios';
import { CorsMiddleware } from './middleware/cors.middleware';
import { FaithGivingDataModule } from '@faith-giving/faith-giving.data';
import { FaithGivingServiceModule } from '@faith-giving/faith-giving.service';
import { IndividualModule } from './individual/individual.module';
import { AuthModule } from './auth/auth.module';

@Module({
  imports: [
    GivingModule,
    IndividualModule,
    AuthModule,
    AdminModule,
    ConfigModule.forRoot({
      envFilePath: '.env',
    }),
    HttpModule,
    FaithGivingDataModule,
    FaithGivingServiceModule
  ],
  controllers: [AppController],
  providers: [AppService],
  
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorsMiddleware).forRoutes('*');//
  }
}
