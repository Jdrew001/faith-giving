import { Controller, Get, Query } from '@nestjs/common';

import { AppService } from './app.service';
import { UserService, ReferenceService } from '@faith-giving/faith-giving.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly userService: UserService,
    private readonly refService: ReferenceService) {}

  @Get()
  async getData() {
    return await this.userService.findAdmins();
  }

  @Get("test")
  async getTestData() {
    return "deployed!@@"
  }

  @Get("reference")
  async getReferenceData(@Query('projects') projects?: string) {
    return await this.refService.findForGiving(projects === 'true');
  }//a

  @Get('environment')
  getEnv() {
    return process.env.NODE_ENV
  }

  @Get('version')
  getVersion() {
    return this.appService.getVersion();
  }
}
