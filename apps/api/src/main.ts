import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

export async function createApp() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableShutdownHooks();
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Đơn Phượng Tiểu Nhị API').setVersion('1').build());
  SwaggerModule.setup('api/docs', app, doc);
  return { app, doc };
}

if (require.main === module) {
  createApp().then(({ app }) => app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0'));
}
