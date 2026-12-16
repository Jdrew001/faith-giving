import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AdminAuthService, maxAge } from './admin-auth.service';

const cookieName = 'faith_admin';
const cookie = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'strict' as const,
  path:
    process.env.NODE_ENV === 'production'
      ? '/giving-api/api/admin'
      : '/api/admin',
});

export type AdminRequest = Request & { adminId: string; remainingMs: number };

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private auth: AdminAuthService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const session = await this.auth.authorize(req.cookies?.[cookieName]);
    req.adminId = session.userId;
    req.remainingMs = session.remainingMs;
    return true;
  }
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(private auth: AdminAuthService) {}

  @Post('requestOtp')
  async request(@Body('phone') phone: unknown, @Req() req: Request) {
    await this.auth.request(phone, req.ip);
    return { success: true };
  }

  @Post('verifyOtp')
  async verify(
    @Body() body: { phone: unknown; code: unknown },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const token = await this.auth.verify(body?.phone, body?.code, req.ip);
    res.cookie(cookieName, token, { ...cookie(), maxAge });
    return { success: true, remainingMs: maxAge };
  }

  @UseGuards(AdminGuard)
  @Get('session')
  session(@Req() req: AdminRequest) {
    return { success: true, remainingMs: req.remainingMs };
  }

  @Post('signOut')
  async signOut(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    await this.auth.revoke(req.cookies?.[cookieName]);
    res.clearCookie(cookieName, cookie());
    return { success: true };
  }
}
