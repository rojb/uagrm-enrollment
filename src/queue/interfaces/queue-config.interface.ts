export interface QueueConfig {
    name: string;
    endpoints: string[];
    defaultJobOptions?: {
        attempts?: number;
        backoff?: {
            type: 'exponential' | 'fixed';
            delay: number;
        };
        removeOnComplete?: number | boolean;
        removeOnFail?: number | boolean;
    };
}

export interface WorkerConfig {
    queueName: string;
    concurrency: number;
}

export interface JobData {
    endpoint: string;
    payload: any;
    timestamp: number;
    metadata?: Record<string, any>;
}

export interface QueueInfo {
    name: string;
    counts: {
        waiting?: number;
        active?: number;
        completed?: number;
        failed?: number;
        delayed?: number;
        paused?: number;
        [key: string]: number | undefined;
    };
    workersCount: number;
    workers: Array<{
        index: number;
        concurrency: number;
        isRunning: boolean;
    }>;
    endpoints: string[];
    isPaused: boolean;
}