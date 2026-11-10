BEGIN;

INSERT INTO permissions (code, name) VALUES
  ('tenant.create', 'Create tenant'),
  ('tenant.read', 'View tenants'),
  ('tenant.update', 'Update tenant'),
  ('tenant.change_status', 'Suspend or reactivate tenant'),
  ('tenant_admin.create', 'Create tenant administrator'),
  ('tenant_admin.disable', 'Disable tenant administrator'),
  ('tenant_admin.reset_password', 'Reset tenant administrator password'),
  ('user.read', 'View tenant users'),
  ('user.invite', 'Invite tenant users'),
  ('user.change_role', 'Change tenant user role'),
  ('user.change_status', 'Change tenant user status'),
  ('article.create', 'Create articles and save drafts'),
  ('article.read.all', 'View all tenant articles'),
  ('article.read.own', 'View own articles'),
  ('article.update.all', 'Update all tenant articles and metadata'),
  ('article.update.own', 'Update own articles and metadata'),
  ('article.preview.all', 'Preview all tenant articles'),
  ('article.preview.own', 'Preview own articles'),
  ('article.delete.all', 'Move any tenant article to trash'),
  ('article.delete.own', 'Move own articles to trash'),
  ('article.restore', 'Restore articles from trash'),
  ('article.publish', 'Publish and unpublish articles'),
  ('review.submit.all', 'Submit and withdraw any tenant article'),
  ('review.submit.own', 'Submit and withdraw own articles'),
  ('review.queue.read', 'View review queue'),
  ('review.decide', 'Approve or reject articles'),
  ('category.read', 'View categories'),
  ('category.manage', 'Create, update, delete and reorder categories'),
  ('media.upload', 'Upload media'),
  ('media.read', 'View and insert media'),
  ('media.delete.all', 'Delete any tenant media'),
  ('media.delete.own', 'Delete own media'),
  ('tenant_settings.update', 'Update tenant site settings')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
JOIN permissions ON
  (roles.code = 'SUPERADMIN' AND permissions.code IN (
    'tenant.create', 'tenant.read', 'tenant.update', 'tenant.change_status',
    'tenant_admin.create', 'tenant_admin.disable', 'tenant_admin.reset_password'
  )) OR
  (roles.code = 'ADMIN' AND permissions.code IN (
    'user.read', 'user.invite', 'user.change_role', 'user.change_status',
    'article.create', 'article.read.all', 'article.update.all', 'article.preview.all',
    'article.delete.all', 'article.restore', 'article.publish', 'review.submit.all',
    'review.queue.read', 'review.decide', 'category.read', 'category.manage',
    'media.upload', 'media.read', 'media.delete.all', 'tenant_settings.update'
  )) OR
  (roles.code = 'EDITOR' AND permissions.code IN (
    'article.create', 'article.read.own', 'article.update.own', 'article.preview.own',
    'article.delete.own', 'review.submit.own', 'category.read', 'media.upload',
    'media.read', 'media.delete.own'
  ))
ON CONFLICT DO NOTHING;

COMMIT;
