import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  loginSchema,
  registerUserSchema,
  type AuthResponse,
  type UserProfile,
} from '@nyx/contracts';
import {
  LoginUseCase,
  LogoutAllSessionsUseCase,
  LogoutUseCase,
  RefreshSessionUseCase,
  RegisterUserUseCase,
} from '../application/use-cases/auth.use-cases';
import type { IssuedSession } from '../application/session-token.service';
import { CurrentUser, Public } from '../infrastructure/decorators/auth.decorators';
import { REFRESH_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE_PATH } from '../auth.constants';

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return undefined;
}

/**
 * Reads the refresh token from the httpOnly cookie, or from the request body for clients that
 * do not keep cookies.
 */
function readRefreshToken(request: Request, body: unknown): string | undefined {
  const fromCookie = readCookie(request, REFRESH_TOKEN_COOKIE);
  if (fromCookie) {
    return fromCookie;
  }
  if (body && typeof body === 'object' && 'refreshToken' in body) {
    const value = (body as { refreshToken: unknown }).refreshToken;
    return typeof value === 'string' && value.length <= 200 ? value : undefined;
  }
  return undefined;
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    path: REFRESH_TOKEN_COOKIE_PATH,
  };
}

function sendSession(response: Response, session: IssuedSession): AuthResponse {
  response.cookie(REFRESH_TOKEN_COOKIE, session.refreshToken, {
    ...cookieOptions(),
    expires: session.refreshTokenExpiresAt,
  });
  return {
    accessToken: session.accessToken,
    accessTokenExpiresIn: session.accessTokenExpiresIn,
    user: session.user,
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerUserUseCase: RegisterUserUseCase,
    private readonly loginUseCase: LoginUseCase,
    private readonly refreshSessionUseCase: RefreshSessionUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly logoutAllSessionsUseCase: LogoutAllSessionsUseCase,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async register(
    @Body() body: unknown,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const parseResult = registerUserSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return sendSession(
      response,
      await this.registerUserUseCase.execute(parseResult.data, ipAddress),
    );
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async login(
    @Body() body: unknown,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const parseResult = loginSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return sendSession(response, await this.loginUseCase.execute(parseResult.data, ipAddress));
  }

  /**
   * Exchanges a refresh token for a new access token and a new refresh token.
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Body() body: unknown,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    try {
      const session = await this.refreshSessionUseCase.execute(
        readRefreshToken(request, body),
        ipAddress,
      );
      return sendSession(response, session);
    } catch (error) {
      response.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions());
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.logoutUseCase.execute(readRefreshToken(request, body));
    response.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions());
  }

  /**
   * Ends every session of the current user and invalidates all access tokens issued so far.
   */
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.logoutAllSessionsUseCase.execute(user.id, ipAddress);
    response.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions());
  }

  @Get('me')
  getProfile(@CurrentUser() user: UserProfile): UserProfile {
    return user;
  }
}
