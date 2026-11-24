import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { TEAM_EVENT_TYPES, type TeamEventType } from '@bloom-builder/shared';
import { type HydratedDocument, Types } from 'mongoose';

/** The team's log (M5.2): who invited, cancelled, joined, removed whom. Never edited. */
@Schema({ collection: 'teamEvents' })
export class TeamEventEntry {
  @Prop({ type: String, required: true, enum: TEAM_EVENT_TYPES })
  type: TeamEventType;

  /** The admin who acted; the new admin themselves for `joined`. */
  @Prop({ type: Types.ObjectId, default: null })
  actorId: Types.ObjectId | null;

  /** The person concerned. */
  @Prop({ type: String, required: true })
  email: string;

  @Prop({ type: Types.ObjectId, default: null })
  userId: Types.ObjectId | null;

  @Prop({ type: Date, required: true, default: () => new Date() })
  at: Date;
}

export type TeamEventDocument = HydratedDocument<TeamEventEntry>;
export const TeamEventSchema = SchemaFactory.createForClass(TeamEventEntry);
TeamEventSchema.index({ at: -1 });
