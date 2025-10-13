import { Module, DynamicModule } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QueueManagementService } from './queue-management/queue-management.service';
import { QueueManagementController } from './controllers/queue-management.controller';


@Module({})
export class QueueManagementModule {
  static forRoot(): DynamicModule {
    return {
      module: QueueManagementModule,
      imports: [
        BullModule.forRoot({
          connection: {
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT || '6379'),
            maxRetriesPerRequest: null,
          },
        }),
      ],
      providers: [QueueManagementService],
      controllers: [QueueManagementController],
      exports: [QueueManagementService],
    };
  }
}