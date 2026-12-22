import { NextResponse } from 'next/server';
import { validateUploadedFile } from '@/lib/uploadValidator';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const courseId = (formData.get('courseId') as string) || 'general';

    if (!file) {
      return NextResponse.json({ status: 'error', message: 'No file provided' }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY;

    const buffer = await file.arrayBuffer();

    const validation = validateUploadedFile(buffer, file.name, file.type);
    if (!validation.ok) {
      return NextResponse.json(
        { status: 'error', message: validation.message },
        { status: validation.status }
      );
    }

    const safeCourse = courseId.replace(/[^a-zA-Z0-9._-]/g, '_') || 'general';
    const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectPath = `${safeCourse}/${safeName}`;

    let supabaseError = '';
    if (supabaseUrl && supabaseKey) {
      const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'recordings';
      const uploadRes = await fetch(
        `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/${bucket}/${objectPath}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseKey}`,
            apikey: supabaseKey,
            'Content-Type': validation.detectedType || file.type || 'application/octet-stream',
            'x-upsert': 'true',
          },
          body: buffer,
        }
      ).catch((e) => {
        supabaseError = e?.message || 'Supabase fetch failed';
        return null;
      });

      if (uploadRes && uploadRes.ok) {
        const publicUrl = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/${objectPath}`;
        return NextResponse.json({
          status: 'success',
          url: publicUrl,
          fileName: file.name,
          path: objectPath,
        });
      } else if (uploadRes) {
        const errText = await uploadRes.text().catch(() => '');
        supabaseError = `Supabase storage (${uploadRes.status}): ${errText || uploadRes.statusText}`;
      }
    } else {
      supabaseError = 'Supabase storage env vars (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) are missing.';
    }

    // Local disk fallback (only works in writable local/VPS environments, not Vercel serverless)
    if (process.env.VERCEL) {
      return NextResponse.json(
        { status: 'error', message: supabaseError || 'Cloud storage upload failed on Vercel.' },
        { status: 500 }
      );
    }

    const fs = await import('fs');
    const path = await import('path');
    const dir = path.join(process.cwd(), 'public', 'uploads', 'curriculum', safeCourse);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, safeName), Buffer.from(buffer));

    return NextResponse.json({
      status: 'success',
      url: `/uploads/curriculum/${encodeURIComponent(safeCourse)}/${encodeURIComponent(safeName)}`,
      fileName: file.name,
      path: objectPath,
    });
  } catch (err: any) {
    return NextResponse.json(
      { status: 'error', message: err?.message || 'Upload failed' },
      { status: 500 }
    );
  }
}
