export const SYSTEM = 'super_admin';
export const PROJECT_ASSIGN = 'settings.users.assign_project';
export const actionTrackerKey = 'project.action_tracker';
export const documentKey = 'project.documents';
const standard = ['view', 'create', 'edit', 'delete', 'change_status'];
export type DataScope = 'GLOBAL' | 'PROJECT';
interface MenuGroup {
  key: string;
  label: string;
  icon: string;
  children: {
    key: string;
    label: string;
    icon: string;
    routePath: string;
    dataScope: DataScope;
    actions: string[];
  }[];
}
export const catalog: MenuGroup[] = [
  {
    key: 'project',
    label: 'Project Management',
    icon: 'Briefcase',
    children: [
      {
        key: 'project.passwords',
        label: 'Password Management',
        icon: 'Key',
        routePath: '/project/passwords',
        dataScope: 'PROJECT',
        actions: [...standard, 'reveal', 'copy'],
      },
      {
        key: 'project.content_calendar',
        label: 'Content Calendar',
        icon: 'CalendarBlank',
        routePath: '/project/content-calendar',
        dataScope: 'PROJECT',
        actions: standard,
      },
      {
        key: actionTrackerKey,
        label: 'Action Tracker',
        icon: 'Target',
        routePath: '/project/action-tracker',
        dataScope: 'PROJECT',
        actions: standard,
      },
      {
        key: 'project.tasks',
        label: 'Task Management',
        icon: 'ListChecks',
        routePath: '/project/tasks',
        dataScope: 'PROJECT',
        actions: [...standard, 'assign'],
      },
      {
        key: documentKey,
        label: 'Document Library',
        icon: 'Files',
        routePath: '/project/documents',
        dataScope: 'PROJECT',
        actions: [...standard, 'upload', 'download'],
      },
    ],
  },
  {
    key: 'settings',
    label: 'Settings Master',
    icon: 'SlidersHorizontal',
    children: [
      {
        key: 'settings.roles',
        label: 'Role Management',
        icon: 'ShieldCheck',
        routePath: '/settings/roles',
        dataScope: 'GLOBAL',
        actions: ['view', 'create', 'edit', 'delete', 'change_status', 'manage_permissions'],
      },
      {
        key: 'settings.users',
        label: 'User Management',
        icon: 'Users',
        routePath: '/settings/users',
        dataScope: 'GLOBAL',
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
      {
        key: 'settings.projects',
        label: 'Project Master',
        icon: 'Folders',
        routePath: '/settings/projects',
        dataScope: 'GLOBAL',
        actions: ['view'],
      },
      {
        key: 'settings.password_categories',
        label: 'Password Category Master',
        icon: 'Tag',
        routePath: '/settings/password-categories',
        dataScope: 'GLOBAL',
        actions: standard,
      },
    ],
  },
];
export const registered = new Set(
  catalog.flatMap((root) => root.children.flatMap((c) => c.actions.map((a) => c.key + '.' + a))),
);
