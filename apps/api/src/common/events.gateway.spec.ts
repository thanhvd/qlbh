import { hashToken } from './auth';
import { EventsGateway } from './events.gateway';

it('kiểm lại phiên định kỳ: ngắt socket có phiên hết hạn/bị xoá/người dùng bị tắt (#16)', async () => {
  const user = (active: boolean) => ({ id: 1, name: 'a', phone: '1', roles: [], active, shipper: null });
  const sessions: Record<string, unknown> = {
    [hashToken('ok')]: { expiresAt: new Date(Date.now() + 60_000), user: user(true) },
    [hashToken('expired')]: { expiresAt: new Date(Date.now() - 1), user: user(true) },
    [hashToken('off')]: { expiresAt: new Date(Date.now() + 60_000), user: user(false) },
  };
  const prisma = { session: { findUnique: async ({ where }: { where: { id: string } }) => sessions[where.id] ?? null } };
  const sock = (sid: string) => ({ handshake: { headers: { cookie: `sid=${sid}` } }, disconnect: jest.fn() });
  const clients = { ok: sock('ok'), expired: sock('expired'), off: sock('off'), deleted: sock('deleted') };
  const gw = new EventsGateway(prisma as never);
  gw.server = { sockets: { sockets: new Map(Object.entries(clients)) } } as never;

  await gw.recheck();
  expect(clients.ok.disconnect).not.toHaveBeenCalled();
  for (const c of [clients.expired, clients.off, clients.deleted]) expect(c.disconnect).toHaveBeenCalledWith(true);
});
