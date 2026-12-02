import { IsString, IsOptional, IsInt, Min } from 'class-validator';

export class EndSpeakingSessionDto {
  @IsString()
  @IsOptional()
  status?: 'COMPLETED' | 'ABANDONED' | 'FAILED';

  @IsInt()
  @IsOptional()
  @Min(0)
  durationSeconds?: number;
}

