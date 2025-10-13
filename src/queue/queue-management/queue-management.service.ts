import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Worker, Job, QueueEvents } from 'bullmq';
import { QueueConfig, JobData, QueueInfo } from '../interfaces/queue-config.interface';
import { ModuleRef } from '@nestjs/core';

@Injectable()
export class QueueManagementService implements OnModuleDestroy {
    private readonly logger = new Logger(QueueManagementService.name);
    private queues: Map<string, Queue> = new Map();
    private workers: Map<string, Worker[]> = new Map();
    private queueEvents: Map<string, QueueEvents> = new Map();
    private endpointToQueue: Map<string, string> = new Map();
    private readonly redisConnection: any;

    constructor(private moduleRef: ModuleRef) {
        this.redisConnection = {
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT || '6379'),
            maxRetriesPerRequest: null,
        };
        this.logger.log('🚀 Queue Management Service inicializado');
    }

    /**
     * Crear una nueva cola en caliente
     */
    async createQueue(config: QueueConfig): Promise<Queue> {
        if (this.queues.has(config.name)) {
            throw new Error(`La cola '${config.name}' ya existe`);
        }

        const queue = new Queue(config.name, {
            connection: this.redisConnection,
            defaultJobOptions: config.defaultJobOptions || {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 1000,
                },
                removeOnComplete: 100,
                removeOnFail: 50,
            },
        });

        this.queues.set(config.name, queue);

        // Mapear endpoints a esta cola
        config.endpoints.forEach((endpoint) => {
            this.endpointToQueue.set(endpoint, config.name);
        });

        // Crear QueueEvents para monitoreo
        const queueEvents = new QueueEvents(config.name, {
            connection: this.redisConnection,
        });

        this.setupQueueEventListeners(queueEvents, config.name);
        this.queueEvents.set(config.name, queueEvents);

        this.logger.log(`✅ Cola '${config.name}' creada con endpoints: ${config.endpoints.join(', ')}`);
        return queue;
    }

    /**
     * Eliminar una cola
     */
    async removeQueue(queueName: string): Promise<void> {
        const queue = this.queues.get(queueName);
        if (!queue) {
            throw new Error(`La cola '${queueName}' no existe`);
        }

        // Cerrar todos los workers de esta cola
        const workers = this.workers.get(queueName) || [];
        await Promise.all(workers.map((w) => w.close()));
        this.workers.delete(queueName);

        // Cerrar QueueEvents
        const queueEvents = this.queueEvents.get(queueName);
        if (queueEvents) {
            await queueEvents.close();
            this.queueEvents.delete(queueName);
        }

        // Remover mapeo de endpoints
        for (const [endpoint, queue] of this.endpointToQueue.entries()) {
            if (queue === queueName) {
                this.endpointToQueue.delete(endpoint);
            }
        }

        await queue.close();
        this.queues.delete(queueName);
        this.logger.log(`🗑️  Cola '${queueName}' eliminada`);
    }

    /**
     * Agregar endpoints a una cola existente
     */
    addEndpointsToQueue(queueName: string, endpoints: string[]): void {
        if (!this.queues.has(queueName)) {
            throw new Error(`La cola '${queueName}' no existe`);
        }

        endpoints.forEach((endpoint) => {
            this.endpointToQueue.set(endpoint, queueName);
        });

        this.logger.log(`➕ Endpoints agregados a '${queueName}': ${endpoints.join(', ')}`);
    }

    /**
     * Remover endpoints de una cola
     */
    removeEndpointsFromQueue(queueName: string, endpoints: string[]): void {
        endpoints.forEach((endpoint) => {
            if (this.endpointToQueue.get(endpoint) === queueName) {
                this.endpointToQueue.delete(endpoint);
            }
        });

        this.logger.log(`➖ Endpoints removidos de '${queueName}': ${endpoints.join(', ')}`);
    }

    /**
     * Agregar worker en caliente
     */
    async addWorker(
        queueName: string,
        concurrency: number = 1,
        customProcessor?: (job: Job) => Promise<any>
    ): Promise<Worker> {
        if (!this.queues.has(queueName)) {
            throw new Error(`La cola '${queueName}' no existe`);
        }

        const processor = customProcessor || this.defaultProcessor.bind(this);

        const worker = new Worker(queueName, processor, {
            connection: this.redisConnection,
            concurrency,
        });

        // Inicializar array de workers si no existe
        if (!this.workers.has(queueName)) {
            this.workers.set(queueName, []);
        }

        this.workers.get(queueName)!.push(worker);
        this.setupWorkerEventListeners(worker, queueName);

        this.logger.log(`👷 Worker agregado a '${queueName}' con concurrencia: ${concurrency}`);
        return worker;
    }

    /**
     * Remover worker en caliente
     */
    async removeWorker(queueName: string, workerIndex: number = 0): Promise<void> {
        const workers = this.workers.get(queueName);
        if (!workers || workers.length === 0) {
            throw new Error(`No hay workers para la cola '${queueName}'`);
        }

        if (workerIndex >= workers.length) {
            throw new Error(`Índice de worker inválido: ${workerIndex}`);
        }

        const worker = workers[workerIndex];
        await worker.close();
        workers.splice(workerIndex, 1);

        this.logger.log(`🚫 Worker ${workerIndex} removido de '${queueName}'`);
    }

    /**
     * Cambiar concurrencia de un worker en caliente
     */
    setWorkerConcurrency(queueName: string, workerIndex: number, concurrency: number): void {
        const workers = this.workers.get(queueName);
        if (!workers || !workers[workerIndex]) {
            throw new Error(`Worker no encontrado en cola '${queueName}' índice ${workerIndex}`);
        }

        workers[workerIndex].concurrency = concurrency;
        this.logger.log(
            `⚙️  Concurrencia de worker ${workerIndex} en '${queueName}' cambiada a: ${concurrency}`
        );
    }

    /**
     * Agregar trabajo a una cola basado en endpoint
     */
    async addJob(endpoint: string, payload: any, options?: any): Promise<Job | null> {
        const queueName = this.endpointToQueue.get(endpoint);
        if (!queueName) {
            this.logger.warn(`⚠️  No hay cola asignada para el endpoint: ${endpoint}`);
            return null;
        }

        const queue = this.queues.get(queueName);
        if (!queue) {
            throw new Error(`Cola '${queueName}' no encontrada`);
        }

        const jobData: JobData = {
            endpoint,
            payload,
            timestamp: Date.now(),
        };

        const job = await queue.add(`${endpoint}-job`, jobData, options);
        this.logger.log(`📤 Job ${job.id} agregado a '${queueName}' para endpoint '${endpoint}'`);
        return job;
    }

    /**
     * Agregar trabajo directo a una cola específica
     */
    async addJobToQueue(queueName: string, jobName: string, data: any, options?: any): Promise<Job> {
        const queue = this.queues.get(queueName);
        if (!queue) {
            throw new Error(`Cola '${queueName}' no existe`);
        }

        const job = await queue.add(jobName, data, options);
        this.logger.log(`📤 Job ${job.id} agregado a '${queueName}'`);
        return job;
    }

    /**
     * Procesador por defecto
     */
    private async defaultProcessor(job: Job): Promise<any> {
        const { endpoint, payload, timestamp } = job.data as JobData;

        this.logger.log(`⚙️  Procesando job ${job.id} - Endpoint: ${endpoint}`);
        this.logger.debug(`Payload: ${JSON.stringify(payload)}`);

        // Simular procesamiento
        await new Promise((resolve) => setTimeout(resolve, 1000));

        return {
            success: true,
            endpoint,
            processedAt: Date.now(),
            duration: Date.now() - timestamp,
        };
    }

    /**
     * Configurar listeners de eventos de cola
     */
    private setupQueueEventListeners(queueEvents: QueueEvents, queueName: string): void {
        queueEvents.on('completed', ({ jobId }) => {
            this.logger.log(`✅ Job ${jobId} completado en '${queueName}'`);
        });

        queueEvents.on('failed', ({ jobId, failedReason }) => {
            this.logger.error(`❌ Job ${jobId} falló en '${queueName}': ${failedReason}`);
        });

        queueEvents.on('progress', ({ jobId, data }) => {
            this.logger.debug(`📊 Progreso del job ${jobId}: ${JSON.stringify(data)}`);
        });
    }

    /**
     * Configurar listeners de eventos de worker
     */
    private setupWorkerEventListeners(worker: Worker, queueName: string): void {
        worker.on('completed', (job) => {
            this.logger.log(`🎉 Worker completó job ${job.id} de '${queueName}'`);
        });

        worker.on('failed', (job, err) => {
            this.logger.error(`💥 Worker falló job ${job?.id} de '${queueName}': ${err.message}`);
        });

        worker.on('error', (err) => {
            this.logger.error(`🔥 Error en worker de '${queueName}': ${err.message}`);
        });
    }

    /**
     * Obtener información de todas las colas
     */
    async getQueuesInfo(): Promise<Record<string, QueueInfo>> {
        const info: Record<string, QueueInfo> = {};

        for (const [name, queue] of this.queues.entries()) {
            const counts = await queue.getJobCounts();
            const workers = this.workers.get(name) || [];
            const endpoints = Array.from(this.endpointToQueue.entries())
                .filter(([_, queueName]) => queueName === name)
                .map(([endpoint]) => endpoint);
            const isPaused = await queue.isPaused();

            info[name] = {
                name,
                counts,
                workersCount: workers.length,
                workers: workers.map((w, idx) => ({
                    index: idx,
                    concurrency: w.concurrency,
                    isRunning: w.isRunning(),
                })),
                endpoints,
                isPaused,
            };
        }

        return info;
    }

    /**
     * Obtener información de una cola específica
     */
    async getQueueInfo(queueName: string): Promise<QueueInfo | null> {
        const queue = this.queues.get(queueName);
        if (!queue) return null;

        const counts = await queue.getJobCounts();
        const workers = this.workers.get(queueName) || [];
        const endpoints = Array.from(this.endpointToQueue.entries())
            .filter(([_, queue]) => queue === queueName)
            .map(([endpoint]) => endpoint);
        const isPaused = await queue.isPaused();

        return {
            name: queueName,
            counts,
            workersCount: workers.length,
            workers: workers.map((w, idx) => ({
                index: idx,
                concurrency: w.concurrency,
                isRunning: w.isRunning(),
            })),
            endpoints,
            isPaused,
        };
    }

    /**
     * Pausar cola
     */
    async pauseQueue(queueName: string): Promise<void> {
        const queue = this.queues.get(queueName);
        if (!queue) throw new Error(`Cola '${queueName}' no existe`);

        await queue.pause();
        this.logger.log(`⏸️  Cola '${queueName}' pausada`);
    }

    /**
     * Reanudar cola
     */
    async resumeQueue(queueName: string): Promise<void> {
        const queue = this.queues.get(queueName);
        if (!queue) throw new Error(`Cola '${queueName}' no existe`);

        await queue.resume();
        this.logger.log(`▶️  Cola '${queueName}' reanudada`);
    }

    /**
     * Limpiar trabajos completados/fallidos
     */
    async cleanQueue(queueName: string, grace: number = 5000): Promise<void> {
        const queue = this.queues.get(queueName);
        if (!queue) throw new Error(`Cola '${queueName}' no existe`);

        await queue.clean(grace, 1000, 'completed');
        await queue.clean(grace, 1000, 'failed');
        this.logger.log(`🧹 Cola '${queueName}' limpiada`);
    }

    /**
     * Obtener lista de nombres de colas
     */
    getQueueNames(): string[] {
        return Array.from(this.queues.keys());
    }

    /**
     * Verificar si existe una cola
     */
    hasQueue(queueName: string): boolean {
        return this.queues.has(queueName);
    }

    /**
     * Obtener mapeo de endpoints
     */
    getEndpointMapping(): Record<string, string> {
        return Object.fromEntries(this.endpointToQueue);
    }

    /**
     * Cerrar todo el sistema
     */
    async onModuleDestroy() {
        this.logger.log('🛑 Cerrando Queue Management Service...');

        // Cerrar todos los workers
        for (const [queueName, workers] of this.workers.entries()) {
            await Promise.all(workers.map((w) => w.close()));
        }

        // Cerrar todos los queue events
        for (const queueEvents of this.queueEvents.values()) {
            await queueEvents.close();
        }

        // Cerrar todas las colas
        for (const queue of this.queues.values()) {
            await queue.close();
        }

        this.queues.clear();
        this.workers.clear();
        this.queueEvents.clear();
        this.endpointToQueue.clear();

        this.logger.log('✅ Queue Management Service cerrado correctamente');
    }
}