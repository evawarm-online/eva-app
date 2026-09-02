import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding production database...')

  // Only create the AppSettings singleton — everything else is added via the UI
  await prisma.appSettings.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      timezone: 'Asia/Kolkata',
      emailProvider: 'gmail', // Real Gmail sending by default
      schedulerActive: true,
    },
  })

  console.log('✅ AppSettings created (emailProvider: gmail, schedulerActive: true)')

  await prisma.activityLog.create({
    data: { message: 'Production database initialized', level: 'info' },
  })

  console.log('🎉 Seed complete! Add clients, inboxes and recipients via the dashboard.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
