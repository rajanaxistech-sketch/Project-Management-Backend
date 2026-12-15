import { EntityManager } from 'typeorm';
import { Setting } from '../../entities/setting.entity';
export async function seedSettings(m: EntityManager) {
  let count = 0;
  for (const [key, value] of Object.entries({
    APP_NAME: 'Project Management System',
    DEFAULT_PAGE_SIZE: '10',
  })) {
    if (!(await m.existsBy(Setting, { key }))) {
      await m.insert(Setting, { key, value });
      count++;
    }
  }
  return count;
}
