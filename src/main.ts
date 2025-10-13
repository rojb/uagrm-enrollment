import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const config = new DocumentBuilder()
    .setTitle('Enrollment API')
    .setDescription(`UAGRM's enrollment API`)
    .setVersion('1.0')
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, documentFactory);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );

  app.enableCors();
  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`🚀 Aplicación corriendo en puerto ${port}`);
  logger.log(`📚 Documentación de API disponible en http://localhost:${port}/queues`);
}
bootstrap();
