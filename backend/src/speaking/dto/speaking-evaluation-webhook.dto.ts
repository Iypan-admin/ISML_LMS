import { IsString, IsOptional, IsNumber, IsInt } from 'class-validator';

export class SpeakingEvaluationWebhookDto {
  @IsString()
  @IsOptional()
  sessionId?: string;

  @IsString()
  @IsOptional()
  studentId?: string;

  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsNumber()
  @IsOptional()
  pronunciationScorePct?: number;

  @IsNumber()
  @IsOptional()
  fluencyScorePct?: number;

  @IsNumber()
  @IsOptional()
  grammarScorePct?: number;

  @IsNumber()
  @IsOptional()
  vocabularyScorePct?: number;

  @IsNumber()
  @IsOptional()
  accuracyScorePct?: number;

  @IsNumber()
  @IsOptional()
  overallScorePct?: number;

  @IsInt()
  @IsOptional()
  totalTurns?: number;

  @IsString()
  @IsOptional()
  aiFeedbackText?: string;

  @IsString()
  @IsOptional()
  rollingSummary?: string;

  @IsOptional()
  evaluationPayload?: any;
}

