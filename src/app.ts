import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { appConfig } from './config/env';
import documents from './routes/document-library.routes';
import categories from './routes/task-category.routes';
import tracker from './routes/action-tracker.routes';
import calendar from './routes/content-calendar.routes';
import routes from './routes';
import { errorHandler } from './middlewares/error.middleware';
import { notFound } from './middlewares/not-found.middleware';
import { requestLogger } from './middlewares/request-logger.middleware';
export const app = express();
app.set('trust proxy', 'loopback');
app.use(requestLogger);
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(
  helmet(),
  cors({ origin: new URL(appConfig().FRONTEND_URL).origin }),
  express.json({ limit: '64kb' }),
);
app.use(
  ['/api/projects/:projectId/content-calendar', '/api/v1/projects/:projectId/content-calendar'],
  calendar,
);
app.use(
  ['/api/projects/:projectId/task-categories', '/api/v1/projects/:projectId/task-categories'],
  categories,
);
app.use(
  ['/api/projects/:projectId/action-tracker', '/api/v1/projects/:projectId/action-tracker'],
  tracker,
);
app.use(
  ['/api/projects/:projectId/document-library', '/api/v1/projects/:projectId/document-library'],
  documents,
);
app.use('/api/v1', routes);
app.use(notFound, errorHandler);
