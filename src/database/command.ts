import { source } from './data-source';
import { APP_ENV, db } from '../config/env';
export async function run(action: () => Promise<void>) {
  console.log(APP_ENV, db.DB_HOST, db.DB_NAME);
  try {
    await source.initialize();
    await action();
  } catch (e) {
    console.error(
      'Database command failed:',
      e instanceof Error ? e.message.replaceAll(db.DB_PASSWORD, '[redacted]') : 'Unknown error',
    );
    process.exitCode = 1;
  } finally {
    if (source.isInitialized) {
      await source.destroy();
      console.log('Database connection closed');
    }
  }
}
