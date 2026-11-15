import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as argon2 from 'argon2';

/** argon2id with the library defaults (OWASP-recommended parameters). */
@Injectable()
export class PasswordService implements OnModuleInit {
  /** Verified against when the email is unknown, so login timing doesn't reveal which emails exist. */
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash('dummy-password-for-timing', { type: argon2.argon2id });
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(hash: string | undefined, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash ?? this.dummyHash, password);
    } catch {
      return false;
    }
  }

  /** Burns the same time as a real verification. */
  async verifyDummy(password: string): Promise<false> {
    await this.verify(undefined, password);
    return false;
  }
}
