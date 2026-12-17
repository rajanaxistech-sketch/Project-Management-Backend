import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { ActionTrackerItem as Item } from '../entities/action-tracker.entity';
import { Source, Status, normalize } from '../constants/action-tracker';
import { ApiError } from '../utils/api-error';
import { calculateActionFlag } from '../utils/action-tracker-flag';
import { Parsed, workbook } from '../utils/action-tracker-excel';
import { code, createSchema, Input, Query } from '../validators/action-tracker.validator';
import { identity, insert } from './action-tracker.service';
import * as repo from '../repositories/action-tracker.repository';
type Owner = {
  name: string;
  firstName: string;
  lastName?: string | null;
  email: string;
  id: string;
};
export function directory(users: Owner[]) {
  const emails = new Map<string, Owner>(),
    names = new Map<string, Owner[]>();
  for (const u of users) {
    emails.set(normalize(u.email), u);
    for (const name of new Set([
      normalize(u.name),
      normalize(u.firstName + ' ' + (u.lastName ?? '')),
    ])) {
      const group = names.get(name) ?? [];
      group.push(u);
      names.set(name, group);
    }
  }
  function resolve(value: string) {
    const key = normalize(value),
      email = emails.get(key);
    return email ? [email] : (names.get(key) ?? []);
  }
  return {
    resolve,
    display: (u: Pick<Owner, 'name' | 'id' | 'email'>) => {
      const matches = resolve(u.name);
      return matches.length === 1 && matches[0].id === u.id ? u.name : u.email;
    },
  };
}
export async function download(c: repo.Context, query?: Query) {
  const m = source.manager,
    users = await repo.owners(m, c.project.id);
  const { display } = directory(users);
  const data = query ? (await repo.items(m, c, query, undefined, true)).rows : undefined;
  return workbook(
    await repo.settings(m, c.project),
    users.map(display),
    data?.map((x) => ({ ...x, owner: display({ ...x.owner, email: x.owner.email! }) })),
  );
}
type Issue = { rowNumber: number; field: string; code: string; message: string };
type Match =
  { rowNumber: number; referenceNo?: string } | { actionId: string; referenceNo: string };
export async function processRows(
  m: EntityManager,
  c: repo.Context,
  data: Parsed,
  mode?: 'ALL_OR_NOTHING' | 'VALID_ONLY',
) {
  const { trackerName, trackerOwner, skippedExampleRows, rows } = data;
  const projectId = c.project.id;
  const { resolve } = directory(await repo.owners(m, projectId));
  const settings = await repo.settings(m, c.project);
  const warnings: string[] = [],
    errors: Issue[] = [],
    duplicates: (Issue & { match: Match })[] = [];
  if (trackerName && normalize(trackerName) !== normalize(settings.trackerName))
    warnings.push('Tracker name differs from project settings. Settings will not change.');
  const schema = createSchema(c.day, true);
  const checked = rows.map(({ rowNumber, owner, invalid, input }) => {
    const matches = resolve(owner);
    const issues: Issue[] = invalid.map((field) => ({
      rowNumber,
      field,
      code: 'INVALID_EXCEL_FILE',
      message: 'Formulas and error cells are not allowed.',
    }));
    if (matches.length !== 1)
      issues.push({
        rowNumber,
        field: 'owner',
        code: matches.length ? 'OWNER_AMBIGUOUS' : 'OWNER_NOT_FOUND',
        message: matches.length
          ? 'Multiple owners match. Use a unique email.'
          : 'Owner not found in active project users.',
      });
    const result = schema.safeParse({ ...input, ownerId: matches[0]?.id });
    if (!result.success)
      for (const i of result.error.issues) {
        const field = String(i.path[0]);
        if (field !== 'ownerId')
          issues.push({ rowNumber, field, code: code(field, i.message), message: i.message });
      }
    errors.push(...issues);
    return {
      rowNumber,
      ownerName: matches[0]?.name ?? owner,
      input,
      value: issues.length ? undefined : result.data,
    };
  });
  const refs = new Map<string, Match>(),
    hashes = new Map<string, Match>();
  const inputs = checked.flatMap((r) => (r.value ? [r.value] : []));
  const references = inputs.flatMap((x) => (x.referenceNo ? [x.referenceNo] : []));
  const keys = inputs.filter((x) => !x.referenceNo).map(identity);
  if (inputs.length) {
    const existing = await m.find(Item, {
      select: { id: true, referenceNo: true, identityHash: true },
      where: [
        { projectId, referenceNo: In(references) },
        { projectId, identityHash: In(keys) },
      ],
      withDeleted: true,
    });
    for (const x of existing) {
      const match = { actionId: x.id, referenceNo: x.referenceNo };
      refs.set(x.referenceNo, match);
      hashes.set(x.identityHash, match);
    }
  }
  const valid: Input[] = [];
  const preview = checked.map(({ input, rowNumber, ownerName, value }) => {
    const row = { rowNumber, ownerName, ...(value ?? input) };
    if (!value) return { ...row, validationStatus: 'INVALID' };
    const { referenceNo } = value,
      key = identity(value);
    const match = referenceNo ? refs.get(referenceNo) : hashes.get(key);
    if (match)
      duplicates.push({
        rowNumber,
        field: referenceNo ? 'referenceNo' : 'action',
        match,
        code: referenceNo ? 'ACTION_REFERENCE_ALREADY_EXISTS' : 'POTENTIAL_DUPLICATE',
        message: referenceNo
          ? 'Reference already exists.'
          : 'Matching action, person, owner and dates.',
      });
    else {
      valid.push(value);
      if (referenceNo) refs.set(referenceNo, { rowNumber, referenceNo });
      hashes.set(key, { rowNumber, referenceNo });
    }
    if (value.status === Status.COMPLETED)
      warnings.push('Row ' + rowNumber + ': completion time unknown. completedAt will be null.');
    return {
      ...row,
      ...calculateActionFlag(value, c.day),
      validationStatus: match ? 'DUPLICATE' : 'VALID',
    };
  });
  const totalRows = rows.length,
    validRows = valid.length,
    duplicateRows = duplicates.length,
    invalidRows = totalRows - validRows - duplicateRows;
  const summary = {
    trackerName,
    trackerOwner,
    totalRows,
    validRows,
    invalidRows,
    duplicateRows,
    skippedExampleRows,
    canImport: validRows > 0,
    errors,
    duplicates,
    warnings,
  };
  if (!mode) return { ...summary, preview };
  if (!validRows || (mode === 'ALL_OR_NOTHING' && validRows !== totalRows))
    throw new ApiError(
      422,
      'Workbook validation failed. No actions imported.',
      !validRows
        ? 'EXCEL_NO_VALID_RECORDS'
        : invalidRows
          ? 'EXCEL_INVALID_ROWS'
          : 'EXCEL_DUPLICATE_REFERENCES',
      summary,
    );
  const inserted = await insert(m, c, valid, Source.EXCEL);
  return {
    ...summary,
    importedRows: inserted.length,
    generatedReferences: valid.filter((v) => !v.referenceNo).length,
    skippedRows: totalRows - validRows,
  };
}
