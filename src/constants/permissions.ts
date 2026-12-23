export const SYSTEM = 'super_admin';
export const PROJECT_ASSIGN = 'settings.users.assign_project';
export const taskCategoryKey = 'project.task_category';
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
        key: 'project.dashboard',
        label: 'Dashboard',
        icon: 'ChartBar',
        routePath: '/project/dashboard',
        dataScope: 'PROJECT',
        actions: ['view', 'employee'],
      },
      {
        key: 'project.approvals',
        label: 'Approvals',
        icon: 'Check',
        routePath: '/project/approvals',
        dataScope: 'PROJECT',
        actions: ['view', 'submit', 'review'],
      },
      {
        key: 'settings.password_categories',
        label: 'Password Category Management',
        icon: 'Tag',
        routePath: '/project/password-categories',
        dataScope: 'PROJECT',
        actions: standard,
      },
      {
        key: 'project.passwords',
        label: 'Password Management',
        icon: 'Key',
        routePath: '/project/passwords',
        dataScope: 'PROJECT',
        actions: [...standard, 'reveal', 'copy', 'manage_access'],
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
        key: taskCategoryKey,
        label: 'Task Category',
        icon: 'Tag',
        routePath: '/project/task-categories',
        dataScope: 'PROJECT',
        actions: standard,
      },
      {
        key: actionTrackerKey,
        label: 'Action Tracker',
        icon: 'Target',
        routePath: '/project/action-tracker',
        dataScope: 'PROJECT',
        actions: [...standard, 'work'],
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
        key: 'settings.companies',
        label: 'Company Master',
        icon: 'Buildings',
        routePath: '/settings/companies',
        dataScope: 'GLOBAL',
        actions: ['view'],
      },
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
    ],
  },
];
export const registered = new Set(
  catalog.flatMap((root) => root.children.flatMap((c) => c.actions.map((a) => c.key + '.' + a))),
);
