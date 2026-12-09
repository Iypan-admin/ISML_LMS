import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';

const RUN_LIVE_E2E = process.env.RUN_LIVE_E2E === 'true';

async function waitForServer(url: string, timeoutMs = 25000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

function killAndWait(proc: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (proc.killed || proc.exitCode !== null) return resolve();
    proc.once('exit', () => resolve());
    proc.kill('SIGKILL');
    setTimeout(resolve, 3000);
  });
}

(RUN_LIVE_E2E ? describe : describe.skip)('Real OS Process Hard-Kill & Restart Recovery E2E', () => {
  const port = 4199;
  const baseUrl = `http://127.0.0.1:${port}`;
  const suffix = Date.now().toString(36);
  const classId = `e2e-os-cls-${suffix}`;
  let prisma: PrismaClient;
  let proc1: ChildProcess | null = null;
  let proc2: ChildProcess | null = null;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    if (proc1) await killAndWait(proc1);
    if (proc2) await killAndWait(proc2);
    if (prisma) {
      await prisma.$executeRawUnsafe(`DELETE FROM "LiveClassActiveStates" WHERE "classId" = $1`, classId).catch(() => {});
      await prisma.$executeRawUnsafe(`DELETE FROM "LiveClassWaitingRoom" WHERE "classId" = $1`, classId).catch(() => {});
      await prisma.$disconnect();
    }
  });

  it('recovers active classroom state and waiting room after real OS process SIGKILL + restart', async () => {
    const backendDir = path.resolve(__dirname, '..');
    const env = { ...process.env, PORT: String(port) };

    // 1. Spawn real OS Node.js Process 1
    proc1 = spawn('node', ['dist/main.js'], { cwd: backendDir, env, stdio: 'ignore' });
    await waitForServer(`${baseUrl}/api/live-classes`);

    // 2. Write state over real HTTP to Process 1
    const cRes = await fetch(`${baseUrl}/api/live-classes/${classId}/share-content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'DOCUMENT', title: 'OS Kill Survival Slides', url: 'https://cdn.example.com/os.pdf' }),
    });
    expect(cRes.ok).toBe(true);

    const chatRes = await fetch(`${baseUrl}/api/live-classes/${classId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderId: 'stu-os', senderName: 'OS Tester', role: 'student', text: 'Survived SIGKILL!' }),
    });
    expect(chatRes.ok).toBe(true);

    const permRes = await fetch(`${baseUrl}/api/live-classes/${classId}/media-permissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowStudentMic: true, allowStudentVideo: true }),
    });
    expect(permRes.ok).toBe(true);

    const waitRes = await fetch(`${baseUrl}/api/live-classes/${classId}/request-join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu-os', studentName: 'OS Tester', regNo: 'OS-001' }),
    });
    expect(waitRes.ok).toBe(true);

    // 3. Hard-kill OS Process 1 (SIGKILL — zero shutdown hooks allowed!)
    await killAndWait(proc1);
    proc1 = null;

    // 4. Spawn fresh OS Node.js Process 2 on the same port
    proc2 = spawn('node', ['dist/main.js'], { cwd: backendDir, env, stdio: 'ignore' });
    await waitForServer(`${baseUrl}/api/live-classes`);

    // 5. Verify all state recovered from PostgreSQL via Process 2 HTTP endpoints
    const stateJson: any = await (await fetch(`${baseUrl}/api/live-classes/${classId}/interactive-state`)).json();
    expect(stateJson?.data?.sharedContent?.title).toBe('OS Kill Survival Slides');
    expect(stateJson?.data?.messages?.[0]?.text).toBe('Survived SIGKILL!');
    expect(stateJson?.data?.permissions?.allowStudentMic).toBe(true);
    expect(stateJson?.data?.permissions?.allowStudentVideo).toBe(true);

    const reqJson: any = await (await fetch(`${baseUrl}/api/live-classes/${classId}/join-requests`)).json();
    expect(reqJson?.data?.some((w: any) => w.studentId === 'stu-os')).toBe(true);

    await killAndWait(proc2);
    proc2 = null;
  }, 60000);
});
