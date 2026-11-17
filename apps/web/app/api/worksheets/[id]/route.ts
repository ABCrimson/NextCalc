import { prisma } from '@nextcalc/database';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';

/**
 * DELETE /api/worksheets/:id — Soft-delete a worksheet
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const worksheet = await prisma.worksheet.findUnique({
    where: { id },
    select: { userId: true, deletedAt: true },
  });

  // Another user's worksheet is indistinguishable from a missing one
  if (!worksheet || worksheet.deletedAt || worksheet.userId !== session.user.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  await prisma.worksheet.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  return NextResponse.json({ success: true });
}
