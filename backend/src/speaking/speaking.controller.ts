
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Headers,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { SpeakingService } from './speaking.service';
import { PromptInjectionGuard } from '../common/prompt-injection.guard';
import { StartSpeakingSessionDto } from './dto/start-speaking-session.dto';
import { EndSpeakingSessionDto } from './dto/end-speaking-session.dto';
import { SpeakingEvaluationWebhookDto } from './dto/speaking-evaluation-webhook.dto';
import { ProcessSpeakingTurnDto } from './dto/process-speaking-turn.dto';

@Controller('api/speaking')
export class SpeakingController {
  constructor(private readonly speakingService: SpeakingService) {}

  /**
   * Initiates a live speaking session for a student.
   * Generates a signed LiveKit token and registers the session.
   * Validates student ownership via JWT if Authorization header is provided.
   */
  @Post('session/start')
  @HttpCode(HttpStatus.OK)
  async startSession(
    @Body() dto: StartSpeakingSessionDto,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.speakingService.startSession(dto, authHeader);
  }

  /**
   * Processes a live speaking turn: transcribes/accepts student speech,
   * generates contextual AI teacher response via LLM in the target language,
   * increments turn count, and updates session metrics in the database.
   */
  @Post('session/:sessionId/turn')
  @HttpCode(HttpStatus.OK)
  @UseGuards(PromptInjectionGuard)
  async processTurn(
    @Param('sessionId') sessionId: string,
    @Body() dto: ProcessSpeakingTurnDto,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.speakingService.processTurn(sessionId, dto, authHeader);
  }

  /**
   * Ends an active speaking practice session.
   */
  @Post('session/:sessionId/end')
  @HttpCode(HttpStatus.OK)
  async endSession(
    @Param('sessionId') sessionId: string,
    @Body() dto: EndSpeakingSessionDto,
  ) {
    return this.speakingService.endSession(sessionId, dto);
  }

  /**
   * Primary Evaluation Webhook called upon session completion.
   */
  @Post('session/:sessionId/evaluation')
  @HttpCode(HttpStatus.OK)
  async saveEvaluation(
    @Param('sessionId') sessionId: string,
    @Body() dto: SpeakingEvaluationWebhookDto,
  ) {
    return this.speakingService.saveEvaluation(sessionId, dto);
  }

  /**
   * Evaluation Webhook alias (/eval) to ensure 100% route contract consistency.
   */
  @Post('session/:sessionId/eval')
  @HttpCode(HttpStatus.OK)
  async saveEvaluationAlias(
    @Param('sessionId') sessionId: string,
    @Body() dto: SpeakingEvaluationWebhookDto,
  ) {
    return this.speakingService.saveEvaluation(sessionId, dto);
  }

  /**
   * Retrieves single session details by ID or room name.
   */
  @Get('session/:sessionId')
  async getSession(@Param('sessionId') sessionId: string) {
    return this.speakingService.getSession(sessionId);
  }

  /**
   * Returns speaking practice history for a student or institution.
   * Automatically isolates student history if authenticated with STUDENT role.
   */
  @Get('history')
  async getHistory(
    @Query('studentId') studentId?: string,
    @Query('tenantId') tenantId?: string,
    @Query('limit') limit?: string,
    @Headers('authorization') authHeader?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.speakingService.getHistory(studentId, tenantId, parsedLimit, authHeader);
  }

  /**
   * Retrieves curriculum context (languages, levels, courses, lessons, scenarios)
   * to populate Structured Learning and Personal Practice selectors.
   */
  @Get('curriculum-context')
  async getCurriculumContext(@Query('studentId') studentId?: string) {
    return this.speakingService.getCurriculumContext(studentId);
  }
}

