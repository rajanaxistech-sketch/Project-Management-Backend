import { RequestHandler } from 'express';
import * as service from '../services/auth.service';
import { ok } from '../utils/api-response';
import { recoveryMessage } from '../constants/messages';

export const login: RequestHandler = async (req, res) => {
  const { email, password } = res.locals.body;
  ok(res, 'Signed in', await service.login(email, password));
};
export const me: RequestHandler = (req, res) =>
  ok(res, 'Your profile', service.profile(req.account!));
export const logout: RequestHandler = async (req, res) => {
  await service.logout(req.account!);
  ok(res, 'Signed out');
};
export const change: RequestHandler = async (req, res) => {
  const { currentPassword, newPassword } = res.locals.body;
  await service.change(req.account!, currentPassword, newPassword);
  ok(res, 'Password changed');
};
export const forgot: RequestHandler = (req, res) => {
  service.requestRecovery(res.locals.body.email);
  ok(res, recoveryMessage);
};
export const reset: RequestHandler = async (req, res) => {
  const { token, newPassword } = res.locals.body;
  await service.reset(token, newPassword);
  ok(res, 'Password reset');
};
