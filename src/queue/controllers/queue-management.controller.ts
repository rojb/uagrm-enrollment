import {
    Controller,
    Get,
    Post,
    Delete,
    Patch,
    Body,
    Param,
    HttpCode,
    HttpStatus,
    ParseIntPipe,
} from '@nestjs/common';
import { QueueManagementService } from '../queue-management/queue-management.service';
import {
    CreateQueueDto,
    AddWorkerDto,
    UpdateConcurrencyDto,
    AddEndpointsDto,
    AddJobDto,
    CleanQueueDto,
} from '../dtos/create-queue.dto';

@Controller('queues')
export class QueueManagementController {
    constructor(private readonly queueService: QueueManagementService) { }

    // ========== GESTIÓN DE COLAS ==========

    @Post()
    @HttpCode(HttpStatus.CREATED)
    async createQueue(@Body() createQueueDto: CreateQueueDto) {
        await this.queueService.createQueue(createQueueDto);
        return {
            success: true,
            message: `Cola '${createQueueDto.name}' creada exitosamente`,
        };
    }

    @Delete(':name')
    @HttpCode(HttpStatus.OK)
    async removeQueue(@Param('name') name: string) {
        await this.queueService.removeQueue(name);
        return {
            success: true,
            message: `Cola '${name}' eliminada exitosamente`,
        };
    }

    @Get()
    async getAllQueuesInfo() {
        const info = await this.queueService.getQueuesInfo();
        return {
            success: true,
            data: info,
        };
    }

    @Get(':name')
    async getQueueInfo(@Param('name') name: string) {
        const info = await this.queueService.getQueueInfo(name);
        if (!info) {
            return {
                success: false,
                message: `Cola '${name}' no encontrada`,
            };
        }
        return {
            success: true,
            data: info,
        };
    }

    @Post(':name/pause')
    @HttpCode(HttpStatus.OK)
    async pauseQueue(@Param('name') name: string) {
        await this.queueService.pauseQueue(name);
        return {
            success: true,
            message: `Cola '${name}' pausada`,
        };
    }

    @Post(':name/resume')
    @HttpCode(HttpStatus.OK)
    async resumeQueue(@Param('name') name: string) {
        await this.queueService.resumeQueue(name);
        return {
            success: true,
            message: `Cola '${name}' reanudada`,
        };
    }

    @Post(':name/clean')
    @HttpCode(HttpStatus.OK)
    async cleanQueue(@Param('name') name: string, @Body() cleanDto: CleanQueueDto) {
        await this.queueService.cleanQueue(name, cleanDto.grace);
        return {
            success: true,
            message: `Cola '${name}' limpiada`,
        };
    }

    // ========== GESTIÓN DE ENDPOINTS ==========

    @Post(':name/endpoints')
    @HttpCode(HttpStatus.OK)
    addEndpoints(@Param('name') name: string, @Body() dto: AddEndpointsDto) {
        this.queueService.addEndpointsToQueue(name, dto.endpoints);
        return {
            success: true,
            message: 'Endpoints agregados exitosamente',
        };
    }

    @Delete(':name/endpoints')
    @HttpCode(HttpStatus.OK)
    removeEndpoints(@Param('name') name: string, @Body() dto: AddEndpointsDto) {
        this.queueService.removeEndpointsFromQueue(name, dto.endpoints);
        return {
            success: true,
            message: 'Endpoints removidos exitosamente',
        };
    }

    @Get('mapping/endpoints')
    getEndpointMapping() {
        const mapping = this.queueService.getEndpointMapping();
        return {
            success: true,
            data: mapping,
        };
    }

    // ========== GESTIÓN DE WORKERS ==========

    @Post(':name/workers')
    @HttpCode(HttpStatus.CREATED)
    async addWorker(@Param('name') name: string, @Body() dto: AddWorkerDto) {
        await this.queueService.addWorker(name, dto.concurrency);
        return {
            success: true,
            message: 'Worker agregado exitosamente',
        };
    }

    @Delete(':name/workers/:index')
    @HttpCode(HttpStatus.OK)
    async removeWorker(@Param('name') name: string, @Param('index', ParseIntPipe) index: number) {
        await this.queueService.removeWorker(name, index);
        return {
            success: true,
            message: `Worker ${index} removido exitosamente`,
        };
    }

    @Patch(':name/workers/:index/concurrency')
    @HttpCode(HttpStatus.OK)
    updateWorkerConcurrency(
        @Param('name') name: string,
        @Param('index', ParseIntPipe) index: number,
        @Body() dto: UpdateConcurrencyDto
    ) {
        this.queueService.setWorkerConcurrency(name, index, dto.concurrency);
        return {
            success: true,
            message: 'Concurrencia actualizada exitosamente',
        };
    }

    // ========== GESTIÓN DE JOBS ==========

    @Post('jobs/:endpoint')
    @HttpCode(HttpStatus.CREATED)
    async addJobByEndpoint(@Param('endpoint') endpoint: string, @Body() dto: AddJobDto) {
        const job = await this.queueService.addJob(endpoint, dto.payload, dto.options);

        if (!job) {
            return {
                success: false,
                message: `No hay cola asignada para el endpoint: ${endpoint}`,
            };
        }

        return {
            success: true,
            message: 'Job agregado exitosamente',
            data: {
                jobId: job.id,
                queueName: job.queueName,
            },
        };
    }
}
