// Dữ liệu cấu hình ban đầu theo file Google Sheet hiện tại. Chạy lại an toàn (upsert).
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const locations = [
    { code: 'H1', minutes: 20, far: true, sortOrder: 1 },
    { code: 'H2', minutes: 10, far: true, sortOrder: 2 },
    { code: 'H31', minutes: 10, far: false, sortOrder: 3 },
    { code: 'H32', minutes: 5, far: false, sortOrder: 4, name: 'Nhà' },
    { code: 'H4', minutes: 15, far: true, sortOrder: 5 },
    { code: 'CTY K', minutes: 20, far: true, sortOrder: 10 },
  ];
  for (const l of locations) await prisma.location.upsert({ where: { code: l.code }, create: l, update: {} });

  const slots = [360, 375, 390, 420, 450, 480, 510, 540, 1110, 1140, 1170, 1200];
  for (const m of slots) {
    await prisma.deliverySlot.upsert({ where: { minutes: m }, create: { minutes: m, evening: m >= 15 * 60 }, update: {} });
  }

  await prisma.setting.upsert({
    where: { key: 'dispatch' },
    create: {
      key: 'dispatch',
      value: { mergeWindow: 15, sameBuildingDiscount: 5, minMinutes: 2, returnHome: 5, defaultMinutes: 20, maxPerTrip: 50, maxConcurrent: 2 },
    },
    update: {},
  });

  // Tài khoản nhận chuyển khoản in QR trên bill (doc §13 Q8); BIN NAPAS của TPBank = 970423.
  await prisma.setting.upsert({
    where: { key: 'bank' },
    create: { key: 'bank', value: { bin: '970423', bankName: 'TPBank', accountNo: '00120987001', accountName: 'LAI THI PHUONG' } },
    update: {},
  });

  const phone = process.env.ADMIN_PHONE ?? '0900000000';
  const admin = await prisma.user.upsert({
    where: { phone },
    create: { name: 'Thành', phone, pinHash: await hash(process.env.ADMIN_PIN ?? '1234', 10), roles: ['admin', 'shipper'] },
    update: {},
  });

  const shippers = [
    { name: 'Thành', priority: 1, acceptBefore: null, acceptFrom: null, color: '#1976d2', userId: admin.id },
    { name: 'Lâm', priority: 2, acceptBefore: 390, acceptFrom: 1170, color: '#2e7d32', userId: null },
    { name: 'Phượng', priority: 3, acceptBefore: null, acceptFrom: 390, color: '#c2185b', userId: null },
  ];
  for (const s of shippers) {
    const found = await prisma.shipper.findFirst({ where: { name: s.name } });
    if (!found) await prisma.shipper.create({ data: s });
  }
  console.log(`Seed xong. Admin: ${phone}`);
}

main().finally(() => prisma.$disconnect());
