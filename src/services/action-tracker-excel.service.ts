import { EntityManager, In } from 'typeorm';
import { TaskCategory } from '../entities/task-category.entity';
import { categoryKey, name } from '../validators/task-category.validator';
import { options } from './task-category.service';
import { source } from '../database/data-source';
import { ActionTrackerItem as Item } from '../entities/action-tracker.entity';
import { Source, Status, normalize } from '../constants/action-tracker';
import { ApiError } from '../utils/api-error';
import { calculateActionFlag } from '../utils/action-tracker-flag';
import { Parsed, workbook } from '../utils/action-tracker-excel';
import { code, excelSchema, Input, Query } from '../validators/action-tracker.validator';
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
    emails.set(u.id, u);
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
    c.project.name,
    users.map(display),
    data?.map((x) => ({
      ...x,
      businessUnit: c.project.name,
      owner: x.assignedTo ? display(x.assignedTo) : '',
    })),
    (await options(c.project.id)).map((x) => x.name),
  );
}
type Issue = {
  column?: string;
  value?: string;
  rowNumber: number;
  field: string;
  code: string;
  message: string;
};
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
  const schema = excelSchema(c.day);
  const categories = new Map(
    (
      await m.find(TaskCategory, {
        where: { projectId },
        select: { id: true, normalizedName: true, isActive: true },
      })
    ).map((x) => [x.normalizedName, x]),
  );
  const checked = rows.map(({ rowNumber, owner, invalid, input, taskCategory }) => {
    const matches = resolve(owner);
    const issues: Issue[] = invalid.map((field) => ({
      rowNumber,
      field,
      code: 'INVALID_EXCEL_FILE',
      message: 'Formulas and error cells are not allowed.',
    }));
    if (input.businessUnit && normalize(input.businessUnit) !== normalize(c.project.name))
      issues.push({
        rowNumber,
        field: 'project',
        code: 'PROJECT_ACCESS_DENIED',
        message: 'Project must match the selected workspace.',
      });
    if (owner && matches.length !== 1)
      issues.push({
        rowNumber,
        field: 'assignedTo',
        code: 'EXCEL_INVALID_ASSIGNEE',
        message: matches.length
          ? 'Multiple employees match. Use a unique email.'
          : 'No eligible employee matches this project.',
      });
    const category =
      taskCategory && name.safeParse(taskCategory).success
        ? categories.get(categoryKey(taskCategory))
        : undefined;
    if (taskCategory && !category?.isActive)
      issues.push({
        rowNumber,
        field: 'taskCategory',
        column: 'Task Category',
        value: taskCategory,
        code: category ? 'TASK_CATEGORY_INACTIVE' : 'TASK_CATEGORY_NOT_FOUND',
        message: 'Task category is not available in the selected project.',
      });
    const result = schema.safeParse({
      ...input,
      taskCategoryId: category?.id ?? null,
      assignedTo: owner ? matches[0]?.id : undefined,
    });
    if (!result.success)
      for (const i of result.error.issues) {
        const field = String(i.path[0]);

        issues.push({
          rowNumber,
          field,
          code:
            field === 'estimatedHours' && input.estimatedHours === undefined
              ? 'EXCEL_ESTIMATION_REQUIRED'
              : code(field, i.message),
          message: i.message,
        });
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
        code: referenceNo ? 'EXCEL_DUPLICATE_REFERENCE' : 'POTENTIAL_DUPLICATE',
        message: referenceNo ? 'Reference already exists.' : 'Matching action, assignee and dates.',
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
    templateVersion: data.templateVersion,
    assignedRows: valid.filter((x) => x.assignedTo).length,
    unassignedRows: valid.filter((x) => !x.assignedTo).length,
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
    generatedReferences: inserted.flatMap((x, i) => (valid[i].referenceNo ? [] : [x.referenceNo])),
    skippedRows: totalRows - validRows,
  };
}
