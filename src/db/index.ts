import * as SQLite from 'expo-sqlite';

import { MIGRATIONS } from './schema';

const DB_NAME = 'esla.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Открывает базу и догоняет миграции. Повторные вызовы получают то же
 * соединение — открывать базу дважды нельзя, иначе ловим «database is locked».
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    // Каскадные удаления и WAL: при живом интерфейсе чтения не блокируют запись.
    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    await migrate(db);
    return db;
  })();
  return dbPromise;
}

/**
 * Единственная точка, где начинается транзакция.
 *
 * withTransactionAsync из expo-sqlite — это BEGIN и COMMIT на общем
 * соединении, а нативные вызовы уходят на пул потоков (Dispatchers.IO).
 * Два BEGIN сразу дают «cannot start a transaction within a transaction»,
 * и обработчик второго откатывает транзакцию первого: падают оба, записи
 * первого теряются. Поэтому записи идут по очереди.
 *
 * Цена: запись ждёт другую запись. У нас это единицы строк за раз, и это
 * дешевле withExclusiveTransactionAsync, которому нужно второе соединение
 * к той же базе — ровно то, чего избегает getDb.
 */
let writes: Promise<unknown> = Promise.resolve();

export function transact<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(async () => {
    const db = await getDb();
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result;
  });
  // Сбой одной транзакции не должен останавливать очередь навсегда.
  writes = run.catch(() => undefined);
  return run;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
    });
    // PRAGMA не принимает параметры, поэтому номер версии подставляем в текст.
    // Значение — индекс массива миграций, не пользовательский ввод.
    await db.execAsync(`PRAGMA user_version = ${version + 1}`);
  }
}

/** Только для тестов и отладки: сбрасывает кэш соединения. */
export function resetDbHandle() {
  dbPromise = null;
}
