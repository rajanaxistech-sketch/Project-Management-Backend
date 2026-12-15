import { Router } from 'express';
import { check } from '../controllers/health.controller';
export default Router().get('/health', check);
