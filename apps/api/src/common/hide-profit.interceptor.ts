import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { map } from 'rxjs';
import { isAdmin } from './auth';

// Mọi khoá có chữ profit/cost (profit, unitProfit, wholesaleProfit, profitPct, cost…).
const HIDDEN = /profit|cost/i;

function strip(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(strip);
  if (v && typeof v === 'object' && typeof (v as { toJSON?: unknown }).toJSON !== 'function' && !Buffer.isBuffer(v)) {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !HIDDEN.test(k))
        .map(([k, x]) => [k, strip(x)]),
    );
  }
  return v;
}

/** Chỉ admin thấy lãi/giá vốn: xoá các khoá lãi khỏi mọi response của người dùng khác. */
@Injectable()
export class HideProfitInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const user = ctx.switchToHttp().getRequest().user;
    return next
      .handle()
      .pipe(map((data) => (user && !isAdmin(user) && !(data instanceof StreamableFile) ? strip(data) : data)));
  }
}
