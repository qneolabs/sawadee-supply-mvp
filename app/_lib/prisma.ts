import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/app/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  sawadeePrisma?: PrismaClient;
};

export function getPrisma(): PrismaClient {
  if (globalForPrisma.sawadeePrisma) {
    return globalForPrisma.sawadeePrisma;
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Add your PostgreSQL connection string to .env.",
    );
  }

  const adapter = new PrismaPg({ connectionString });
  const client = new PrismaClient({ adapter });

  globalForPrisma.sawadeePrisma = client;

  return client;
}
