import { createHash } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';
import { decryptCredential } from '../services/password-encryption.service';
import { lockAccess } from './dialect';

function conflict(reason: string): never {
  throw Error('PASSWORD_CATEGORY_MIGRATION_CONFLICT: ' + reason);
}

// Authenticate each retained row in bounded batches. Never log values or write plaintext.
async function verifyCredentials(q: QueryRunner) {
  let offset = 0;
  for (;;) {
    const rows =
      await q.query(`SELECT id,project_id,encrypted_password,password_iv,password_auth_tag,key_version
 FROM project_passwords ORDER BY id OFFSET ${offset} ROWS FETCH NEXT 250 ROWS ONLY`);
    for (const p of rows) {
      try {
        decryptCredential({
          id: p.id,
          projectId: p.project_id,
          encryptedPassword: p.encrypted_password,
          passwordIv: p.password_iv,
          passwordAuthTag: p.password_auth_tag,
          keyVersion: p.key_version,
        });
      } catch {
        conflict('Credential authentication failed. Check retained key versions and integrity.');
      }
    }
    offset += rows.length;
    if (rows.length < 250) return offset;
  }
}
export class PasswordCategoryV61798070400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    if (!q.isTransactionActive) conflict('Transaction required');
    const ms = q.connection.options.type === 'mssql';
    const run = (sql: string, params?: string[]) => q.query(sql, params);
    await lockAccess(q.manager);
    const count = async (table: string) =>
      Number((await run('SELECT COUNT(*) AS n FROM ' + table))[0].n);
    const tables = [
      'password_categories',
      'project_passwords',
      'password_audit_logs',
      'password_recipients',
    ];
    if (ms) {
      for (const t of tables) await count(t + ' WITH(TABLOCKX,HOLDLOCK)');
    } else await run('LOCK TABLE ' + tables.join(',') + ' IN ACCESS EXCLUSIVE MODE');
    if (await q.hasColumn('password_categories', 'project_id')) {
      if (
        !(await q.hasColumn('password_categories', 'link')) ||
        !(await q.hasColumn('password_audit_logs', 'legacy_category_id'))
      )
        conflict('Partial schema');
      return;
    }
    const refs = await run(
      ms
        ? `SELECT OBJECT_NAME(parent_object_id) AS tab,COL_NAME(parent_object_id,parent_column_id) AS col FROM sys.foreign_key_columns WHERE referenced_object_id=OBJECT_ID('password_categories')`
        : `SELECT r.relname AS tab,a.attname AS col FROM pg_constraint k JOIN pg_class r ON r.oid=k.conrelid JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum=ANY(k.conkey) WHERE k.confrelid='password_categories'::regclass`,
    );
    if (
      refs.some(
        (r: { tab: string; col: string }) =>
          !['project_passwords', 'password_audit_logs'].includes(r.tab) || r.col !== 'category_id',
      )
    )
      conflict('Unexpected category dependency');
    const pairs = `SELECT category_id,project_id FROM project_passwords UNION SELECT category_id,project_id FROM password_audit_logs WHERE category_id IS NOT NULL AND project_id IS NOT NULL`;
    if (
      await count(
        '(' +
          pairs +
          ') d LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN password_categories c ON c.id=d.category_id WHERE p.id IS NULL OR c.id IS NULL',
      )
    )
      conflict('Orphan relationship');
    if (
      await count(
        'project_passwords p JOIN password_categories c ON c.id=p.category_id WHERE c.deleted_at IS NOT NULL AND p.deleted_at IS NULL',
      )
    )
      conflict('Live credential references deleted category');
    if (
      await count(
        'password_audit_logs a LEFT JOIN password_categories c ON c.id=a.category_id LEFT JOIN project_passwords p ON p.id=a.password_id WHERE a.category_id IS NOT NULL AND (c.id IS NULL OR p.project_id<>a.project_id)',
      )
    )
      conflict('Ambiguous audit relationship');
    const categories: { id: string; name: string }[] = await run(
      'SELECT id,name FROM password_categories',
    );
    const names = new Map(categories.map((c) => [c.id, c.name]));
    const seen = new Set<string>();
    const mapping: { category_id: string; project_id: string }[] = await run(
      pairs + ' ORDER BY category_id, project_id',
    );
    for (const pair of mapping) {
      const name = names.get(pair.category_id)!;
      const key = pair.project_id + ':' + name.toLowerCase();
      if (seen.has(key) || name !== name.trim().replace(/\s+/gu, ' ') || /\p{Cc}/u.test(name))
        conflict('Invalid or conflicting legacy category name');
      seen.add(key);
    }
    const credentials = await verifyCredentials(q);
    const audits = await count('password_audit_logs'),
      recipients = await count('password_recipients');
    const uuid = ms ? 'uniqueidentifier' : 'uuid',
      str = ms ? 'nvarchar' : 'varchar';
    await run('SELECT * INTO password_category_archive FROM password_categories');
    await run(
      'ALTER TABLE password_category_archive ADD CONSTRAINT category_archive_pk PRIMARY KEY(id)',
    );
    await run(
      `CREATE TABLE password_category_map(old_id ${uuid} NOT NULL,project_id ${uuid} NOT NULL,new_id ${uuid} NOT NULL UNIQUE,PRIMARY KEY(old_id,project_id))`,
    );
    const used = new Set<string>();
    for (const { category_id, project_id } of mapping) {
      const hex = createHash('sha256')
        .update((category_id + ':' + project_id).toLowerCase())
        .digest('hex');
      const id = used.has(category_id)
        ? [
            hex.slice(0, 8),
            hex.slice(8, 12),
            '5' + hex.slice(13, 16),
            'a' + hex.slice(17, 20),
            hex.slice(20, 32),
          ].join('-')
        : category_id;
      used.add(category_id);
      await run(
        'INSERT INTO password_category_map(old_id,project_id,new_id) VALUES ' +
          (ms ? '(@0,@1,@2)' : '($1,$2,$3)'),
        [category_id, project_id, id],
      );
    }
    const remapped = await count(
      'project_passwords p JOIN password_category_map m ON m.old_id=p.category_id AND m.project_id=p.project_id WHERE m.new_id<>m.old_id',
    );
    await run(
      ms
        ? 'ALTER TABLE password_categories DROP CONSTRAINT UQ_20ba66fdd3316928482b40af831'
        : 'DROP INDEX password_category_normalized',
    );
    await run(`ALTER TABLE password_categories ADD project_id ${uuid} NULL`);
    await run(`ALTER TABLE password_categories ADD link ${str}(2048) NULL`);
    await run(`ALTER TABLE password_audit_logs ADD legacy_category_id ${uuid} NULL`);
    for (const col of ['previous_hostname', 'new_hostname'])
      await run(`ALTER TABLE password_audit_logs ADD ${col} ${str}(255) NULL`);
    await run(
      'UPDATE password_categories SET project_id=(SELECT m.project_id FROM password_category_map m WHERE m.new_id=password_categories.id)',
    );
    const fields =
      'name,created_at,updated_at,is_active,deleted_at,created_by,updated_by,deleted_by';
    await run(
      `INSERT INTO password_categories(id,project_id,${fields}) SELECT m.new_id,m.project_id,${fields} FROM password_category_archive a JOIN password_category_map m ON m.old_id=a.id WHERE m.new_id<>m.old_id`,
    );
    // Global audit events stay global and point to the immutable legacy snapshot.
    await run(
      'UPDATE password_audit_logs SET legacy_category_id=category_id,category_id=NULL WHERE project_id IS NULL AND category_id IS NOT NULL',
    );
    for (const t of ['project_passwords', 'password_audit_logs']) {
      const match = `m.old_id=${t}.category_id AND m.project_id=${t}.project_id AND m.old_id<>m.new_id`;
      await run(
        `UPDATE ${t} SET category_id=(SELECT m.new_id FROM password_category_map m WHERE ${match}) WHERE EXISTS(SELECT 1 FROM password_category_map m WHERE ${match})`,
      );
    }
    if ((await count('password_category_archive')) !== categories.length)
      conflict('Archive incomplete');
    await run('DELETE FROM password_categories WHERE project_id IS NULL');
    if (
      (await count('password_categories')) !== mapping.length ||
      (await count('password_audit_logs')) !== audits ||
      (await count('password_recipients')) !== recipients ||
      (await verifyCredentials(q)) !== credentials
    )
      conflict('Count mismatch');
    for (const t of ['project_passwords', 'password_audit_logs']) {
      if (
        await count(
          t +
            ' x LEFT JOIN password_categories c ON c.id=x.category_id AND c.project_id=x.project_id WHERE x.category_id IS NOT NULL AND c.id IS NULL',
        )
      )
        conflict('Project mismatch');
    }
    await run(
      'ALTER TABLE password_categories ALTER COLUMN project_id ' +
        (ms ? 'uniqueidentifier NOT NULL' : 'SET NOT NULL'),
    );
    await run(
      'ALTER TABLE password_categories ADD CONSTRAINT category_project_fk FOREIGN KEY(project_id) REFERENCES projects(id)',
    );
    await run(
      'ALTER TABLE password_categories ADD CONSTRAINT category_project_identity UNIQUE(id,project_id)',
    );
    await run(
      'CREATE UNIQUE INDEX category_project_name ON password_categories(project_id,' +
        (ms ? 'name' : 'lower(name)') +
        ')',
    );
    await run('CREATE INDEX category_project ON password_categories(project_id)');
    await run('CREATE INDEX category_active ON password_categories(project_id,is_active)');
    await run('CREATE INDEX category_deleted ON password_categories(project_id,deleted_at)');
    await run('ALTER TABLE project_passwords DROP CONSTRAINT "FK_50f8fab98dbcaab2f7674f45d37"');
    await run(
      'ALTER TABLE project_passwords ADD CONSTRAINT password_project_category_fk FOREIGN KEY(category_id,project_id) REFERENCES password_categories(id,project_id)',
    );
    console.log('V6 validation (pending transaction commit)', {
      original: categories.length,
      projectCategories: mapping.length,
      credentials,
      remapped,
      archivedUnused: categories.length - used.size,
      requiresLinkSetup: mapping.length,
      conflicts: 0,
    });
  }
  async down() {
    throw Error('Restore the verified pre-V6 backup and matching application version.');
  }
}
