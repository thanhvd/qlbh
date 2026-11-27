import { ArgumentsHost, Catch, ConflictException, ExceptionFilter, NotFoundException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/** Lỗi Prisma thường gặp → HTTP rõ nghĩa thay vì 500: trùng khoá → 409, không tìm thấy → 404. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    if (e.code === 'P2002') {
      const fields = ([] as string[]).concat((e.meta?.target as string[] | string) ?? []).join(', ');
      return super.catch(new ConflictException(`Dữ liệu đã tồn tại (trùng ${fields})`), host);
    }
    if (e.code === 'P2025') return super.catch(new NotFoundException('Không tìm thấy dữ liệu'), host);
    return super.catch(e, host);
  }
}
