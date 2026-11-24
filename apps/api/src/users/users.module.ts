import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MeController } from './me.controller';
import { OwnerService } from './owner.service';
import { PasswordService } from './password.service';
import { RefreshSession, RefreshSessionSchema } from './refresh-session.schema';
import { SessionsService } from './sessions.service';
import { User, UserSchema } from './user.schema';
import { UsersService } from './users.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: RefreshSession.name, schema: RefreshSessionSchema },
    ]),
  ],
  controllers: [MeController],
  providers: [UsersService, PasswordService, SessionsService, OwnerService],
  exports: [UsersService, PasswordService, SessionsService, OwnerService, MongooseModule],
})
export class UsersModule {}
