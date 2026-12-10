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

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { status: 'error', message: 'Supabase storage credentials not configured' },
        { status: 500 }
      );
    }

    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'recordings';
    const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectPath = `${courseId}/${safeName}`;
    const buffer = await file.arrayBuffer();

    const validation = validateUploadedFile(buffer, file.name, file.type);
    if (!validation.ok) {
      return NextResponse.json(
        { status: 'error', message: validation.message },
        { status: validation.status }
      );
    }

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
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      return NextResponse.json(
        { status: 'error', message: `Supabase upload failed: ${errText}` },
        { status: uploadRes.status }
      );
    }

    const publicUrl = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/${objectPath}`;
    return NextResponse.json({
      status: 'success',
      url: publicUrl,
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
