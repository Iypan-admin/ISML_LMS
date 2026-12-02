import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SpeakingService } from './speaking.service';

describe('SpeakingService', () => {
  let service: SpeakingService;
  let mockPrisma: any;
  let mockJwtService: any;

  beforeEach(() => {
    mockPrisma = {
      speakingPracticeSessions: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          ...data,
          startedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
        findUnique: vi.fn().mockImplementation(async ({ where }) => ({
          id: where.id || 'spk_123',
          tenantId: 'inst-01',
          studentUserId: 'user-student',
          roomName: 'speaking_inst-01_user-student_spk_123',
          startedAt: new Date(Date.now() - 60000),
          status: 'ACTIVE',
        })),
        update: vi.fn().mockImplementation(async ({ where, data }) => ({
          id: where.id,
          ...data,
        })),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'spk_123',
            tenantId: 'inst-01',
            studentUserId: 'user-student',
            roomName: 'speaking_inst-01_user-student_spk_123',
            language: 'de',
            proficiencyLevel: 'A1',
            status: 'COMPLETED',
            overallScorePct: '89.5',
            startedAt: new Date(),
          },
        ]),
        findFirst: vi.fn().mockResolvedValue({
          id: 'spk_123',
          roomName: 'speaking_inst-01_user-student_spk_123',
          status: 'ACTIVE',
        }),
      },
      courses: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    mockJwtService = {
      verify: vi.fn().mockImplementation((token: string) => {
        if (token === 'valid_student_jwt') {
          return { sub: 'user-student', role: 'STUDENT', campusId: 'inst-01' };
        }
        if (token === 'valid_admin_jwt') {
          return { sub: 'user-admin', role: 'SUPER_ADMIN', campusId: 'inst-01' };
        }
        throw new Error('Invalid JWT');
      }),
    };

    service = new SpeakingService(mockPrisma as any, mockJwtService as any);
  });

  describe('startSession', () => {
    it('creates an active session and generates a compliant LiveKit room name', async () => {
      const res = await service.startSession({
        studentId: 'std_42',
        studentName: 'Aarav Sharma',
        tenantId: 'inst-01',
        language: 'de',
        proficiencyLevel: 'A1',
        learningMode: 'PERSONAL_PRACTICE',
        scenario: 'FREE_CONVERSATION',
      });

      expect(res.status).toBe('success');
      expect(res.data.roomName).toMatch(/^speaking_inst-01_std_42_spk_/);
      expect(res.data.token).toBeDefined();
      expect(res.data.livekitUrl).toContain('livekit.cloud');
      expect(mockPrisma.speakingPracticeSessions.create).toHaveBeenCalledOnce();
    });

    it('enforces authenticated student ownership when valid JWT Bearer header is provided', async () => {
      const res = await service.startSession(
        {
          studentId: 'malicious_attacker_spoof',
          tenantId: 'other_tenant',
          language: 'ja',
          proficiencyLevel: 'N5',
        },
        'Bearer valid_student_jwt',
      );

      expect(res.status).toBe('success');
      // Overridden by authenticated student identity
      expect(res.data.roomName).toContain('user-student');
      expect(res.data.roomName).not.toContain('malicious_attacker_spoof');
    });
  });

  describe('endSession', () => {
    it('marks session as COMPLETED and calculates duration', async () => {
      const res = await service.endSession('spk_123', {
        status: 'COMPLETED',
        durationSeconds: 120,
      });

      expect(res.status).toBe('success');
      expect(mockPrisma.speakingPracticeSessions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'COMPLETED',
            durationSeconds: 120,
          }),
        }),
      );
    });
  });

  describe('saveEvaluation', () => {
    it('persists speech evaluation scores and updates status to COMPLETED', async () => {
      const res = await service.saveEvaluation('spk_123', {
        pronunciationScorePct: 92.5,
        fluencyScorePct: 88.0,
        grammarScorePct: 90.0,
        vocabularyScorePct: 86.5,
        accuracyScorePct: 91.0,
        totalTurns: 6,
        aiFeedbackText: 'Great flow and pronunciation!',
      });

      expect(res.status).toBe('success');
      expect(mockPrisma.speakingPracticeSessions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'COMPLETED',
            overallScorePct: 89.6,
            totalTurns: 6,
          }),
        }),
      );
    });
  });

  describe('getHistory', () => {
    it('restricts student query to their own sessions when authenticated as STUDENT', async () => {
      const res = await service.getHistory(
        'other_student_id',
        'inst-01',
        20,
        'Bearer valid_student_jwt',
      );

      expect(res.status).toBe('success');
      expect(mockPrisma.speakingPracticeSessions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            studentUserId: 'user-student',
          }),
        }),
      );
    });
  });

  describe('getCurriculumContext', () => {
    it('returns supported languages, scenarios, categories, and curriculum options', async () => {
      const res = await service.getCurriculumContext();

      expect(res.status).toBe('success');
      expect(res.languages).toHaveLength(6);
      const langCodes = res.languages.map((l: any) => l.code);
      expect(langCodes).toEqual(['de', 'fr', 'es', 'en', 'ja', 'ko']);
      expect(res.learningCategories).toHaveLength(12);
    });
  });

  describe('processTurn & Intent-Driven Pedagogical Coach', () => {
    it('processes student speech, generates contextual AI reply, and updates turns count', async () => {
      const res = await service.processTurn('spk_123', {
        text: 'Hello, I want to practice English speaking today.',
        audioDurationSeconds: 3.5,
      });

      expect(res.status).toBe('success');
      expect(res.data.studentText).toBe('Hello, I want to practice English speaking today.');
      expect(res.data.aiText).toBeDefined();
      expect(typeof res.data.aiText).toBe('string');
      expect(res.data.aiText.length).toBeGreaterThan(5);
      expect(res.data.turnNumber).toBe(1);
      expect(res.data.overallScorePct).toBeGreaterThan(0);
      expect(mockPrisma.speakingPracticeSessions.update).toHaveBeenCalled();
    });

    it('rejects turn processing with empty speech text', async () => {
      const res = await service.processTurn('spk_123', {
        text: '   ',
      });

      expect(res.status).toBe('error');
      expect(res.message).toContain('Speech text is empty');
    });

    it('teaches English vocabulary when student asks "I want to learn English vocabulary"', async () => {
      const res = await service.processTurn('spk_123', {
        text: 'I want to learn English vocabulary',
      });

      expect(res.status).toBe('success');
      expect(res.data.aiText.toLowerCase()).toContain('vocabulary');
      expect(res.data.aiText).not.toContain('Could you tell me a little bit more about what you did today');
    });

    it('teaches English grammar when student asks "English grammar can you teach me?"', async () => {
      const res = await service.processTurn('spk_123', {
        text: 'English grammar can you teach me?',
      });

      expect(res.status).toBe('success');
      expect(res.data.aiText.toLowerCase()).toContain('grammar');
      expect(res.data.aiText).not.toContain('Could you tell me a little bit more about what you did today');
    });

    it('identifies and corrects mistakes for "Correct this sentence: I goed to school."', async () => {
      const res = await service.processTurn('spk_123', {
        text: 'Correct this sentence: I goed to school.',
      });

      expect(res.status).toBe('success');
      expect(res.data.aiText.toLowerCase()).toContain('went');
    });

    it('supports Tanglish code-switching for "Daily use English words sollunga."', async () => {
      const res = await service.processTurn('spk_123', {
        text: 'Daily use English words sollunga.',
      });

      expect(res.status).toBe('success');
      expect(res.data.aiText.toLowerCase()).toContain('vocabulary');
    });

    it('strictly guarantees no generic filler is returned for learning requests', async () => {
      const forbiddenFiller = 'Well done! You expressed that very clearly. Could you tell me a little bit more about what you did today?';
      const requests = [
        'Teach me English grammar',
        'I want to learn new words',
        'Correct my grammar',
        'What is the meaning of persistent?',
      ];

      for (const text of requests) {
        const res = await service.processTurn('spk_123', { text });
        expect(res.data.aiText).not.toBe(forbiddenFiller);
        expect(res.data.aiText).not.toContain('Could you tell me a little bit more about what you did today');
      }
    });
  });
});

