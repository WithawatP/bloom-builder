import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** `{ th, en }` embedded in catalog documents. */
@Schema({ _id: false })
export class LocalizedTextProp {
  @Prop({ type: String, required: true })
  th: string;

  @Prop({ type: String, required: true })
  en: string;
}
export const LocalizedTextPropSchema = SchemaFactory.createForClass(LocalizedTextProp);

@Schema({ _id: false })
export class OptionalLocalizedTextProp {
  @Prop({ type: String, default: '' })
  th: string;

  @Prop({ type: String, default: '' })
  en: string;
}
export const OptionalLocalizedTextPropSchema =
  SchemaFactory.createForClass(OptionalLocalizedTextProp);
