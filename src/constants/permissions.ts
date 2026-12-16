export const SYSTEM = 'super_admin';
export const PROJECT_ASSIGN = 'settings.users.assign_project';
export const catalog = [
  {
    key: 'settings',
    label: 'Settings Master',
    children: [
      {
        key: 'settings.roles',
        label: 'Roles',
        actions: ['view', 'create', 'edit', 'delete', 'change_status', 'manage_permissions'],
      },
      {
        key: 'settings.users',
        label: 'Users',
        actions: [
          'view',
          'create',
          'edit',
          'delete',
          'change_status',
          'reset_password',
          'assign_role',
          'assign_project',
        ],
      },
    ],
  },
];
export const registered = new Set(
  catalog.flatMap((root) => root.children.flatMap((c) => c.actions.map((a) => c.key + '.' + a))),
);
