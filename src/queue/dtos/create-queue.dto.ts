import { IsString, IsArray, IsOptional, IsObject, IsNumber, Min } from 'class-validator';

export class CreateQueueDto {
  @IsString()
  name: string;

  @IsArray()
  @IsString({ each: true })
  endpoints: string[];

  @IsOptional()
  @IsObject()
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

export class AddWorkerDto {
  @IsNumber()
  @Min(1)
  concurrency: number = 1;
}

export class UpdateConcurrencyDto {
  @IsNumber()
  @Min(1)
  concurrency: number;
}

export class AddEndpointsDto {
  @IsArray()
  @IsString({ each: true })
  endpoints: string[];
}

export class AddJobDto {
  @IsObject()
  payload: any;

  @IsOptional()
  @IsObject()
  options?: any;
}

export class CleanQueueDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  grace?: number = 5000;
}