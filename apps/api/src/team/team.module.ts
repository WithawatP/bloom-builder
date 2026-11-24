import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminInvite, AdminInviteSchema } from './admin-invite.schema';
import { AdminTeamController, InvitesController } from './team.controllers';
import { TeamEventEntry, TeamEventSchema } from './team-event.schema';
import { TeamService } from './team.service';

/** Back-office team + invitations by email (M5.2, docs/SPEC.md §8 /admin/team). */
@Module({
  imports: [
    UsersModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: AdminInvite.name, schema: AdminInviteSchema },
      { name: TeamEventEntry.name, schema: TeamEventSchema },
    ]),
  ],
  controllers: [AdminTeamController, InvitesController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
