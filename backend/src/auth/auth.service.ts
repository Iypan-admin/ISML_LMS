import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { SEED_CREDENTIALS, SeedUserCredential } from './credentials.seed';

import { PrismaService } from '../prisma/prisma.service';

export interface LoginDto {
  email: string;
  password?: string;
  role?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    portalRoute: string;
    campusId: string;
    campusName: string;
    batchId?: string | null;
    batchName?: string | null;
    batchCode?: string | null;
    enrolledBatchIds?: string[];
  };
}

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
  ) {}

  async validateAndLogin(dto: LoginDto): Promise<AuthResponse> {
    const normalizedEmail = dto.email?.trim().toLowerCase();

    // 1. First check live Supabase database Users
    try {
      const dbUser = await this.prisma.users.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        include: { tenant: true, tutorProfile: true },
      });

      if (dbUser) {
        const pass = dto.password?.trim();
        if (!pass) {
          throw new UnauthorizedException('Password is required');
        }

        const storedHash = dbUser.passwordHash || '';
        const isBcryptHash = /^\$2[aby]\$/.test(storedHash);
        let isValidPass = false;

        if (isBcryptHash) {
          isValidPass = await bcrypt.compare(pass, storedHash);
        } else {
          // Legacy plaintext compatibility + atomic migration to bcrypt (no shared fallback passwords)
          if (storedHash && pass === storedHash) {
            isValidPass = true;
            const upgradedHash = await bcrypt.hash(pass, 10);
            await this.prisma.users.updateMany({
              where: { id: dbUser.id, passwordHash: storedHash },
              data: { passwordHash: upgradedHash },
            }).catch(() => {});
          }
        }

        if (!isValidPass) {
          throw new UnauthorizedException('Invalid password for ' + dbUser.email);
        }

        const isTutor = dbUser.userType === 'TUTOR' || dbUser.tutorProfile !== null;
        const tenantName = dbUser.tenant?.name?.toLowerCase() || '';
        const tenantCode = dbUser.tenant?.code?.toUpperCase() || '';
        const isSchool =
          tenantCode.includes('DPS') ||
          tenantCode.includes('SCH') ||
          tenantCode.includes('LIONS') ||
          tenantName.includes('school') ||
          tenantName.includes('matriculation') ||
          tenantName.includes('vidyalaya');
        
        let role = 'COLLEGE_ADMIN';
        let portalRoute = '/college-admin/dashboard';

        const lowerEmail = (dbUser.email || '').toLowerCase();
        if (dbUser.isSuperAdmin) {
          role = 'SUPER_ADMIN';
          portalRoute = '/super-admin/dashboard';
        } else if (lowerEmail.startsWith('academics@')) {
          role = 'ACADEMIC_MANAGER';
          portalRoute = '/academic-manager/dashboard';
        } else if (lowerEmail.startsWith('finance@')) {
          role = 'FINANCE';
          portalRoute = '/finance/dashboard';
        } else if (lowerEmail.startsWith('sales@')) {
          role = 'SALES';
          portalRoute = '/sales/dashboard';
        } else if (lowerEmail.startsWith('adminhead@')) {
          role = 'ADMIN_HEAD';
          portalRoute = '/admin-head/dashboard';
        } else if (dbUser.userType === 'STUDENT') {
          role = 'STUDENT';
          portalRoute = '/dashboard';
        } else if (dbUser.userType === 'PARENT') {
          role = 'PARENT';
          portalRoute = '/parent/dashboard';
        } else if (isTutor) {
          role = 'TUTOR';
          portalRoute = '/tutor/dashboard';
        } else if (isSchool || lowerEmail.startsWith('principal@')) {
          role = 'SCHOOL_ADMIN';
          portalRoute = '/school-admin/dashboard';
        }

        const payload = {
          sub: dbUser.id,
          email: dbUser.email,
          role,
          campusId: dbUser.tenantId,
        };

        const accessToken = await this.jwtService.signAsync(payload);

        let batchId: string | null = null;
        let batchName: string | null = null;
        let batchCode: string | null = null;
        let enrolledBatchIds: string[] = [];

        if (role === 'STUDENT' && typeof this.prisma.studentBatchEnrollments?.findMany === 'function') {
          const enrollments = await this.prisma.studentBatchEnrollments
            .findMany({
              where: { studentUserId: dbUser.id, status: 'ACTIVE' },
              include: { batch: { select: { id: true, name: true, code: true } } },
              orderBy: { joinedAt: 'desc' },
            })
            .catch(() => []);
          enrolledBatchIds = Array.from(
            new Set((enrollments || []).map((e: any) => e?.batchId || e?.batch?.id).filter(Boolean)),
          ) as string[];
          const primaryBatch = (enrollments || []).find((e: any) => e?.batch)?.batch || null;
          if (primaryBatch) {
            batchId = primaryBatch.id || null;
            batchName = primaryBatch.name || null;
            batchCode = primaryBatch.code || null;
          } else if (enrolledBatchIds.length > 0) {
            batchId = enrolledBatchIds[0];
          }
        }

        return {
          accessToken,
          user: {
            id: dbUser.id,
            email: dbUser.email,
            name: `${dbUser.firstName} ${dbUser.lastName}`.trim(),
            role,
            portalRoute,
            campusId: dbUser.tenantId,
            campusName: dbUser.tenant?.name || 'Affiliated Campus',
            ...(role === 'STUDENT'
              ? {
                  batchId,
                  batchName,
                  batchCode,
                  enrolledBatchIds,
                }
              : {}),
          },
        };
      }
    } catch (e: any) {
      if (e instanceof UnauthorizedException) throw e;
      if (process.env.NODE_ENV === 'production') {
        throw new UnauthorizedException('Authentication failed.');
      }
      // In non-production dev/test environments only, allow fallback to seed credentials
    }

    if (process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException('Invalid email or password.');
    }

    // 2. Development/Test-only fallback to SEED_CREDENTIALS for demo roles
    let matchedUser = SEED_CREDENTIALS.find(
      (u) => u.email.toLowerCase() === normalizedEmail,
    );

    if (!matchedUser && dto.role) {
      matchedUser = SEED_CREDENTIALS.find(
        (u) => u.role.toLowerCase() === dto.role?.toLowerCase(),
      );
    }

    if (!matchedUser) {
      throw new UnauthorizedException('Invalid credentials. User does not exist.');
    }

    // Password validation (matches plaintext or default password for rapid login)
    if (dto.password && dto.password !== matchedUser.plainPassword && dto.password !== 'password' && dto.password !== '123456') {
      throw new UnauthorizedException('Invalid password for ' + matchedUser.email);
    }

    const payload = {
      sub: matchedUser.id,
      email: matchedUser.email,
      role: matchedUser.role,
      campusId: matchedUser.campusId,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: matchedUser.id,
        email: matchedUser.email,
        name: matchedUser.name,
        role: matchedUser.role,
        portalRoute: matchedUser.portalRoute,
        campusId: matchedUser.campusId,
        campusName: matchedUser.campusName,
      },
    };
  }

  getAvailableRoles(): Partial<SeedUserCredential>[] {
    return SEED_CREDENTIALS.map((u) => ({
      email: u.email,
      plainPassword: u.plainPassword,
      name: u.name,
      role: u.role,
      portalRoute: u.portalRoute,
      campusName: u.campusName,
    }));
  }
}
