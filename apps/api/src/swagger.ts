import type { INestApplication } from '@nestjs/common';
import { BRAND_NAME } from '@bloom-builder/shared';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { REFRESH_COOKIE } from './auth/refresh-cookie';

export const DOCS_PATH = 'docs';

/** OpenAPI UI at /docs and JSON at /docs-json. Only mounted outside production. */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle(`${BRAND_NAME} API`)
    .setDescription(
      'Errors always have the shape `{ code, message, details? }`. Money is integer satang. ' +
        'Request/response schemas come from `@bloom-builder/shared` (zod).',
    )
    .setVersion('M1')
    .addBearerAuth()
    .addCookieAuth(REFRESH_COOKIE)
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(DOCS_PATH, app, document, { jsonDocumentUrl: `${DOCS_PATH}-json` });
}
