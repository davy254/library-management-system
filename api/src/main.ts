import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  configureApp(app);
  app.enableShutdownHooks();


  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  app.enableCors();
  
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
