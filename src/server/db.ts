import {PGlite} from '@electric-sql/pglite';
import schemaSql from './schema.sql' with {type: 'text'};
import {seedDatabase} from './seed';

export type DbRow = Record<string, unknown>;

export type Database = {
  driver: 'pglite' | 'postgres';
  query: <T extends DbRow = DbRow>(text: string, params?: unknown[]) => Promise<T[]>;
  exec: (text: string) => Promise<void>;
  close: () => Promise<void>;
};

let database: Database | undefined;
let opening: Promise<Database> | undefined;

async function openDatabase(): Promise<Database> {
  const connectionString = Bun.env.DATABASE_URL?.trim();

  if (connectionString) {
    const sql = new Bun.SQL(connectionString);
    return {
      driver: 'postgres',
      async query<T extends DbRow = DbRow>(text: string, params: unknown[] = []) {
        return (await sql.unsafe<T[]>(text, params)) as T[];
      },
      async exec(text: string) {
        await sql.unsafe(text);
      },
      async close() {
        await sql.close();
      },
    };
  }

  const dataDir = Bun.env.PGLITE_DATA_DIR?.trim() || 'data/quorum-db';
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  return {
    driver: 'pglite',
    async query<T extends DbRow = DbRow>(text: string, params: unknown[] = []) {
      const result = await pg.query<T>(text, params as never[]);
      return result.rows;
    },
    async exec(text: string) {
      await pg.exec(text);
    },
    async close() {
      await pg.close();
    },
  };
}

export async function getDatabase(): Promise<Database> {
  if (database) return database;
  if (!opening) {
    opening = openDatabase().then(client => {
      database = client;
      return client;
    });
  }
  return opening;
}

export async function ensureDatabase(): Promise<Database> {
  const db = await getDatabase();
  await db.exec(schemaSql);
  await seedDatabase(db);
  return db;
}

export async function closeDatabase() {
  if (!database) return;
  const client = database;
  database = undefined;
  opening = undefined;
  await client.close();
}
