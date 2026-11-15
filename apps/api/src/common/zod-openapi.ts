import { Body, HttpStatus, Query } from '@nestjs/common';
import { ApiBody, ApiQuery, ApiResponse, type SchemaObject } from '@nestjs/swagger';
import { ERROR_CODES, type ErrorCode } from '@bloom-builder/shared';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

// Request/response DTOs live once in @bloom-builder/shared as zod schemas (CLAUDE.md conventions).
// These decorators validate with those schemas and render them into the OpenAPI document at /docs.

export function toOpenApiSchema(schema: z.ZodType, io: 'input' | 'output'): SchemaObject {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io,
    unrepresentable: 'any',
  });
  // z.toJSONSchema with target 'openapi-3.0' emits an OpenAPI 3.0 schema object; the cast only
  // bridges zod's JSON Schema typing to @nestjs/swagger's SchemaObject typing.
  return json as SchemaObject;
}

function methodDescriptor(target: object, key: string | symbol | undefined) {
  if (key === undefined) throw new Error('Zod param decorators only work on methods');
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (!descriptor) throw new Error(`No descriptor for ${String(key)}`);
  return { key, descriptor };
}

/** `@Body()` validated + parsed by `schema`, documented as the request body. */
export function ZodBody(schema: z.ZodType): ParameterDecorator {
  return (target, propertyKey, index) => {
    Body(new ZodValidationPipe(schema))(target, propertyKey, index);
    const { key, descriptor } = methodDescriptor(target, propertyKey);
    ApiBody({ schema: toOpenApiSchema(schema, 'input') })(target, key, descriptor);
  };
}

/** `@Query()` validated + parsed by an object `schema`, each property documented. */
export function ZodQuery(schema: z.ZodObject): ParameterDecorator {
  return (target, propertyKey, index) => {
    Query(new ZodValidationPipe(schema))(target, propertyKey, index);
    const { key, descriptor } = methodDescriptor(target, propertyKey);
    for (const [name, field] of Object.entries(schema.shape)) {
      ApiQuery({
        name,
        required: !(field as z.ZodType).safeParse(undefined).success,
        schema: toOpenApiSchema(field as z.ZodType, 'input'),
      })(target, key, descriptor);
    }
  };
}

/** Documents a success response with a shared zod schema. */
export function ApiZodResponse(
  status: HttpStatus,
  schema: z.ZodType,
  description = 'Success',
): MethodDecorator & ClassDecorator {
  return ApiResponse({ status, description, schema: toOpenApiSchema(schema, 'output') });
}

const apiErrorSchema: SchemaObject = {
  type: 'object',
  required: ['code', 'message'],
  properties: {
    code: { type: 'string', enum: [...ERROR_CODES] },
    message: { type: 'string' },
    details: {},
  },
};

/** Documents an error response `{ code, message, details? }` and the codes it can carry. */
export function ApiErrorResponse(
  status: HttpStatus,
  ...codes: ErrorCode[]
): MethodDecorator & ClassDecorator {
  return ApiResponse({ status, description: codes.join(' | '), schema: apiErrorSchema });
}
