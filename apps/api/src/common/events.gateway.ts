import { Global, Module } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { userFromCookie } from './auth';
import { PrismaService } from './prisma.service';

export type Topic = 'orders' | 'debts' | 'dispatch' | 'catalog' | 'config' | 'inventory';

/** Realtime: web nhận "changed" rồi làm mới dữ liệu (TanStack Query invalidate). */
@WebSocketGateway({ path: '/socket.io' })
export class EventsGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;

  constructor(private prisma: PrismaService) {}

  async handleConnection(client: Socket) {
    const user = await userFromCookie(this.prisma, client.handshake.headers.cookie);
    if (!user) client.disconnect(true);
  }

  /** Phiên chỉ kiểm lúc bắt tay → kiểm lại mỗi phút: phiên hết hạn/bị xoá hoặc người dùng bị tắt thì ngắt (#16). */
  @Interval(60_000)
  async recheck() {
    for (const client of this.server?.sockets.sockets.values() ?? []) {
      if (!(await userFromCookie(this.prisma, client.handshake.headers.cookie))) client.disconnect(true);
    }
  }

  emit(topic: Topic, date?: string | null) {
    this.server?.emit('changed', { topic, date: date ?? null });
  }
}

@Global()
@Module({ providers: [EventsGateway], exports: [EventsGateway] })
export class EventsModule {}
