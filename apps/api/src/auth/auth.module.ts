import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { PassportModule } from '@nestjs/passport';
import { AdminInvite, AdminInviteSchema } from '../team/admin-invite.schema';
import { UsersModule } from '../users/users.module';
import { AccountEmailService } from './account-email.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { EmailToken, EmailTokenSchema } from './email-token.schema';
import { JwtStrategy } from './jwt.strategy';
import { TokensService } from './tokens.service';

/**
 * Registers the 'jwt' passport strategy. Other modules protect routes with `@Auth()` /
 * `@Auth('admin')` (auth.decorator.ts) without importing this module. (M5.2) Also the email
 * links: confirm email, forgot/reset password (AccountEmailService).
 */
@Module({
  imports: [
    UsersModule,
    PassportModule,
    JwtModule.register({}),
    MongooseModule.forFeature([
      { name: EmailToken.name, schema: EmailTokenSchema },
      { name: AdminInvite.name, schema: AdminInviteSchema },
    ]),
  ],
  controllers: [AuthController],
  providers: [AuthService, AccountEmailService, TokensService, JwtStrategy],
  exports: [AuthService, AccountEmailService],
})
export class AuthModule {}
