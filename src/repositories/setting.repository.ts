import { source } from '../database/data-source';
import { Setting } from '../entities/setting.entity';
export const getSetting = async (key: string) =>
  (await source.getRepository(Setting).findOneBy({ key }))?.value;
