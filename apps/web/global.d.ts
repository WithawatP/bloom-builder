import type { Locale } from '@bloom-builder/shared';
import type messages from './messages/en.json';

// Type-safe translation keys: t('Health.heading') is checked against en.json.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
