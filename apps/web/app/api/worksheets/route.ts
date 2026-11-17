import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { listWorksheets } from '@/lib/worksheets/list-worksheets';

/**
 * GET /api/worksheets — List current user's worksheets
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ worksheets: [] });
  }

  return NextResponse.json({ worksheets: await listWorksheets(session.user.id) });
}
