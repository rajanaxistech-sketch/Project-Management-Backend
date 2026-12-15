import { source } from '../database/data-source';
export const ping = () => source.query('SELECT 1');
