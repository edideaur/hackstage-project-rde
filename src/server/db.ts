import {PGlite} from '@electric-sql/pglite';
import schemaSql from './schema.sql' with {type: 'text'};
import demoOperatorSql from './demo/migrations/001-operator.sql' with {type: 'text'};
import royaltySql from './royalty/migrations/001-royalty.sql' with {type: 'text'};
import royaltyJsonSql from './royalty/migrations/002-royalty-json.sql' with {type: 'text'};
import {seedDatabase} from './seed';

export type DbRow = Record<string, unknown>;

export type QuerySession = {
  query: <T extends DbRow = DbRow>(text: string, params?: unknown[]) => Promise<T[]>;
  exec: (text: string) => Promise<void>;
};

export type Database = QuerySession & {
  driver: 'pglite' | 'postgres';
  transaction?: <T>(run: (tx: QuerySession) => Promise<T>) => Promise<T>;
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
      async transaction(run) {
        return await sql.begin(tx => run({
          query: (text, params = []) => tx.unsafe(text, params),
          exec: async text => { await tx.unsafe(text); },
        }));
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
    transaction: run => pg.transaction(tx => run({
      query: async (text, params = []) => (await tx.query(text, params as never[])).rows as never,
      exec: async text => { await tx.exec(text); },
    })),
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
  await transact(db, async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(27012)');
    await tx.exec(royaltySql);
    await tx.exec(royaltyJsonSql);
    await tx.exec(demoOperatorSql);
  });
  await seedDatabase(db);
  return db;
}

export function transact<T>(db: Database, run: (session: QuerySession) => Promise<T>) {
  if (!db.transaction) throw new Error('Database does not support transactions');
  return db.transaction(run);
}

export async function closeDatabase() {
  if (!database) return;
  const client = database;
  database = undefined;
  opening = undefined;
  await client.close();
}
