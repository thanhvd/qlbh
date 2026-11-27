import { Global, Module } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { userFromCookie } from './auth';
import { PrismaService } from './prisma.service';

export type Topic = 'orders' | 'debts' | 'dispatch' | 'catalog' | 'config';

/** Realtime: web nhận "changed" rồi làm mới dữ liệu (TanStack Query invalidate). */
@WebSocketGateway({ path: '/socket.io' })
export class EventsGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;

  constructor(private prisma: PrismaService) {}

  async handleConnection(client: Socket) {
    const user = await userFromCookie(this.prisma, client.handshake.headers.cookie);
    if (!user) client.disconnect(true);
  }

  emit(topic: Topic, date?: string | null) {
    this.server?.emit('changed', { topic, date: date ?? null });
  }
}

@Global()
@Module({ providers: [EventsGateway], exports: [EventsGateway] })
export class EventsModule {}
