import { IsString, IsNotEmpty, IsOptional, IsInt, Min, Max } from 'class-validator';

export class StartSpeakingSessionDto {
  @IsString()
  @IsNotEmpty()
  studentId: string;

  @IsString()
  @IsOptional()
  studentName?: string;

  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  language: string; // 'de', 'fr', 'es', 'ja', 'en', 'ko'

  @IsString()
  @IsNotEmpty()
  proficiencyLevel: string; // 'A1'-'C2', 'N5'-'N1', 'Level 1'-'Level 6'

  @IsString()
  @IsOptional()
  framework?: string; // 'CEFR', 'JLPT', 'TOPIK'

  @IsString()
  @IsOptional()
  explanationLanguage?: 'en' | 'ta';

  @IsString()
  @IsOptional()
  learningCategory?: string; // 'VOCABULARY', 'GRAMMAR', 'SPEAKING', etc.

  @IsString()
  @IsOptional()
  learningMode?: string; // 'STRUCTURED', 'PERSONAL_PRACTICE'

  @IsString()
  @IsOptional()
  scenario?: string; // 'FREE_CONVERSATION', 'ROLEPLAY', 'TOPIC_SPEAKING', 'PRONUNCIATION_DRILL', 'INTERVIEW_PREP', 'MOCK_EXAM'

  @IsString()
  @IsOptional()
  courseId?: string;

  @IsString()
  @IsOptional()
  lessonId?: string;

  @IsString()
  @IsOptional()
  topic?: string;

  @IsInt()
  @IsOptional()
  @Min(60)
  @Max(3600)
  maxDurationSeconds?: number;
}

