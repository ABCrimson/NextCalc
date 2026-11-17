/**
 * Sample Data Seed Script
 *
 * Populates a development database with sample data:
 * - Two sample user accounts, both with the USER role
 * - Two folders and three worksheets
 * - Two forum posts, two comments and two upvotes
 * - Three audit log entries
 *
 * Every step looks rows up by a natural key first, so re-running the script
 * leaves existing rows in place instead of failing or duplicating them.
 *
 * The script refuses to run unless DATABASE_URL points at a local host. The
 * shared client uses the Neon serverless driver, which dials wss://<host>/v2 and
 * so cannot reach a plain local Postgres; to seed a Neon development branch,
 * pass --allow-remote-database. Never pass it for the production database.
 *
 * Usage (from packages/database):
 *   pnpm db:seed:samples
 *   pnpm db:seed:samples -- --allow-remote-database   # Neon development branch
 */

import type { Prisma } from '@nextcalc/database';
import { ALLOW_REMOTE_FLAG, openSeedDatabase } from './seed-env';

const { prisma, UserRole, WorksheetVisibility } = await openSeedDatabase({
  requireLocalHost: !process.argv.includes(ALLOW_REMOTE_FLAG),
});

async function seed() {
  console.log('🌱 Seeding database with sample data...\n');

  try {
    // Sample users. Neither gets ADMIN: only promote-admin grants that role.
    console.log('Creating sample users...');

    const testUser = await prisma.user.upsert({
      where: { email: 'test@nextcalc.pro' },
      update: {},
      create: {
        email: 'test@nextcalc.pro',
        name: 'Test User',
        bio: 'A test user for NextCalc Pro',
        role: UserRole.USER,
        emailVerified: new Date(),
      },
    });

    const teamUser = await prisma.user.upsert({
      where: { email: 'team@nextcalc.pro' },
      update: {},
      create: {
        email: 'team@nextcalc.pro',
        name: 'NextCalc Team',
        bio: 'Sample community account',
        role: UserRole.USER,
        emailVerified: new Date(),
      },
    });

    console.log(`✅ Users ready: ${testUser.email}, ${teamUser.email}\n`);

    // Create folders
    console.log('Creating folders...');

    // find-or-create: the compound-unique input types `parentId` as a
    // non-null string, but these root folders have parentId = null. The plain
    // `findFirst` filter accepts null, so we avoid the non-null assertion the
    // upsert form would otherwise require.
    const mathFolder =
      (await prisma.folder.findFirst({
        where: { userId: testUser.id, name: 'Mathematics', parentId: null },
      })) ??
      (await prisma.folder.create({
        data: {
          name: 'Mathematics',
          description: 'Math worksheets and calculations',
          userId: testUser.id,
        },
      }));

    const physicsFolder =
      (await prisma.folder.findFirst({
        where: { userId: testUser.id, name: 'Physics', parentId: null },
      })) ??
      (await prisma.folder.create({
        data: {
          name: 'Physics',
          description: 'Physics calculations and formulas',
          userId: testUser.id,
        },
      }));

    console.log(`✅ Folders ready: ${mathFolder.name}, ${physicsFolder.name}\n`);

    // Worksheets, posts and comments have no unique key, so each is looked up by
    // its natural key (owner plus title or text) before it is created.
    const findOrCreateWorksheet = async (data: Prisma.WorksheetUncheckedCreateInput) =>
      (await prisma.worksheet.findFirst({ where: { userId: data.userId, title: data.title } })) ??
      (await prisma.worksheet.create({ data }));

    const findOrCreatePost = async (data: Prisma.ForumPostUncheckedCreateInput) =>
      (await prisma.forumPost.findFirst({ where: { userId: data.userId, title: data.title } })) ??
      (await prisma.forumPost.create({ data }));

    const findOrCreateComment = async (data: Prisma.CommentUncheckedCreateInput) =>
      (await prisma.comment.findFirst({
        where: {
          postId: data.postId,
          userId: data.userId,
          content: data.content,
          parentId: data.parentId ?? null,
        },
      })) ?? (await prisma.comment.create({ data }));

    // Sample worksheets
    console.log('Creating sample worksheets...');

    const worksheet1 = await findOrCreateWorksheet({
      title: 'Quadratic Equations',
      description: 'Solving quadratic equations with the quadratic formula',
      content: {
        cells: [
          {
            id: 'cell-1',
            type: 'markdown',
            content: '# Quadratic Equations\n\nSolving ax² + bx + c = 0',
          },
          {
            id: 'cell-2',
            type: 'calculation',
            expression: '(-b + sqrt(b^2 - 4*a*c)) / (2*a)',
            variables: { a: 1, b: -5, c: 6 },
            result: '3',
          },
          {
            id: 'cell-3',
            type: 'calculation',
            expression: '(-b - sqrt(b^2 - 4*a*c)) / (2*a)',
            variables: { a: 1, b: -5, c: 6 },
            result: '2',
          },
        ],
      },
      visibility: WorksheetVisibility.PUBLIC,
      userId: testUser.id,
      folderId: mathFolder.id,
    });

    const worksheet2 = await findOrCreateWorksheet({
      title: 'Trigonometric Identities',
      description: 'Common trig identities and calculations',
      content: {
        cells: [
          {
            id: 'cell-1',
            type: 'markdown',
            content: '# Trigonometric Identities\n\n## Pythagorean Identity',
          },
          {
            id: 'cell-2',
            type: 'calculation',
            expression: 'sin(x)^2 + cos(x)^2',
            variables: { x: Math.PI / 4 },
            result: '1',
          },
        ],
      },
      visibility: WorksheetVisibility.PUBLIC,
      userId: testUser.id,
      folderId: mathFolder.id,
    });

    const worksheet3 = await findOrCreateWorksheet({
      title: 'Kinematic Equations',
      description: 'Physics motion calculations',
      content: {
        cells: [
          {
            id: 'cell-1',
            type: 'markdown',
            content: '# Kinematic Equations\n\n## Distance with acceleration',
          },
          {
            id: 'cell-2',
            type: 'calculation',
            expression: 'v0 * t + 0.5 * a * t^2',
            variables: { v0: 10, t: 5, a: 9.8 },
            result: '172.5',
          },
        ],
      },
      visibility: WorksheetVisibility.UNLISTED,
      userId: testUser.id,
      folderId: physicsFolder.id,
    });

    console.log(
      `✅ Worksheets ready: ${worksheet1.title}, ${worksheet2.title}, ${worksheet3.title}\n`,
    );

    // Create forum posts
    console.log('Creating forum posts...');

    const post1 = await findOrCreatePost({
      title: 'How do I plot a 3D surface?',
      content: 'I want to visualize z = sin(x) * cos(y). How do I do this in NextCalc Pro?',
      tags: ['plotting', '3d', 'help'],
      userId: testUser.id,
      isPinned: false,
    });

    const post2 = await findOrCreatePost({
      title: 'Welcome to NextCalc Pro!',
      content:
        'This is a community forum for discussing math, calculations, and features. Feel free to ask questions!',
      tags: ['announcement', 'welcome'],
      userId: teamUser.id,
      isPinned: true,
    });

    console.log(`✅ Forum posts ready: ${post1.title}, ${post2.title}\n`);

    // Create comments
    console.log('Creating comments...');

    const comment1 = await findOrCreateComment({
      content:
        'Go to the Plot page and select "3D Surface" from the dropdown. Then enter your function!',
      postId: post1.id,
      userId: teamUser.id,
    });

    await findOrCreateComment({
      content: 'Thanks! That worked perfectly!',
      postId: post1.id,
      userId: testUser.id,
      parentId: comment1.id,
    });

    console.log('✅ Comments ready\n');

    // Create upvotes
    console.log('Creating upvotes...');

    for (const [targetId, targetType] of [
      [post2.id, 'POST'],
      [comment1.id, 'COMMENT'],
    ] as const) {
      await prisma.upvote.upsert({
        where: { userId_targetId_targetType: { userId: testUser.id, targetId, targetType } },
        update: {},
        create: { userId: testUser.id, targetId, targetType },
      });
    }

    console.log('✅ Upvotes ready\n');

    // Create audit logs
    console.log('Creating audit logs...');

    const auditLogs: Prisma.AuditLogUncheckedCreateInput[] = [
      {
        userId: testUser.id,
        action: 'create',
        entity: 'worksheet',
        entityId: worksheet1.id,
        metadata: { title: worksheet1.title },
      },
      {
        userId: testUser.id,
        action: 'create',
        entity: 'worksheet',
        entityId: worksheet2.id,
        metadata: { title: worksheet2.title },
      },
      {
        userId: teamUser.id,
        action: 'create',
        entity: 'post',
        entityId: post2.id,
        metadata: { title: post2.title },
      },
    ];
    // Audit logs are append-only rows; one with the same user, action and entity counts as seeded.
    for (const log of auditLogs) {
      const { userId = null, action, entity, entityId } = log;
      const existing = await prisma.auditLog.findFirst({
        where: { userId, action, entity, entityId },
      });
      if (!existing) await prisma.auditLog.create({ data: log });
    }

    console.log('✅ Audit logs ready\n');

    // Summary
    const stats = {
      users: await prisma.user.count(),
      folders: await prisma.folder.count(),
      worksheets: await prisma.worksheet.count(),
      posts: await prisma.forumPost.count(),
      comments: await prisma.comment.count(),
      upvotes: await prisma.upvote.count(),
      auditLogs: await prisma.auditLog.count(),
    };

    console.log('📊 Database Statistics:');
    console.log(`   Users: ${stats.users}`);
    console.log(`   Folders: ${stats.folders}`);
    console.log(`   Worksheets: ${stats.worksheets}`);
    console.log(`   Forum Posts: ${stats.posts}`);
    console.log(`   Comments: ${stats.comments}`);
    console.log(`   Upvotes: ${stats.upvotes}`);
    console.log(`   Audit Logs: ${stats.auditLogs}`);
    console.log('');

    console.log('🎉 Database seeded successfully!\n');
    console.log('Sample accounts (both USER):');
    console.log(`   ${testUser.email}`);
    console.log(`   ${teamUser.email}`);
    console.log('');
    console.log('View data in Prisma Studio: pnpm prisma studio');
    console.log('');
  } catch (error) {
    console.error('\n❌ Seeding failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the seed
seed().catch((error) => {
  console.error('Unexpected error:', error);
  process.exit(1);
});
