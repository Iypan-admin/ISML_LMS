import { IsString, IsOptional, IsNumber } from 'class-validator';

export class ProcessSpeakingTurnDto {
  @IsOptional()
  @IsString()
  text?: string;

  @IsOptional()
  @IsString()
  audioBase64?: string;

  @IsOptional()
  @IsString()
  audioMimeType?: string;

  @IsOptional()
  @IsNumber()
  audioDurationSeconds?: number;

  @IsOptional()
  @IsString()
  explanationLanguage?: 'en' | 'ta';

  @IsOptional()
  @IsString()
  learningCategory?: string;
}


