import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { ErrorCode } from '@bloom-builder/shared';
import { isValidObjectId } from 'mongoose';
import { ApiException } from './api-exception';

/** Route ids that are not ObjectIds cannot match anything, so they 404 like a missing document. */
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value) || !isValidObjectId(value)) {
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, 'Not found');
    }
    return value;
  }
}
