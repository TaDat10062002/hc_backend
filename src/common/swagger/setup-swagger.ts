import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

// Mỗi trang chỉ hiển thị các endpoint có @ApiTags bắt đầu bằng một trong các tiền tố.
const SWAGGER_PAGES = [
  {
    name: 'SUPERADMIN',
    path: 'docs/superadmin',
    title: 'Helpcenter API - SUPERADMIN',
    tagPrefixes: ['Authentication', 'Superadmin - '],
  },
  {
    name: 'ADMIN & OTHER ROLES',
    path: 'docs/admin',
    title: 'Helpcenter API - ADMIN & OTHER ROLES',
    tagPrefixes: ['Authentication', 'Admin - ', 'Workspace'],
  },
];

// Tab nằm trong topbar của Swagger nên dùng chung nền ở cả chế độ sáng và tối.
const TAB_CSS = `
  .swagger-ui .topbar .role-tabs { display: flex; flex-flow: row nowrap; white-space: nowrap; gap: 8px; margin: 0 16px; font-family: sans-serif; }
  .swagger-ui .topbar .role-tabs a { flex: none; max-width: none; padding: 8px 20px; border: 2px solid #62a03f; border-radius: 4px; color: #fff; font-size: 14px; font-weight: 700; text-decoration: none; }
  .swagger-ui .topbar .role-tabs a:hover { background: rgba(98, 160, 63, 0.25); }
  .swagger-ui .topbar .role-tabs a[aria-current='page'] { background: #62a03f; }
`;

// Chạy trên trình duyệt: đợi Swagger UI vẽ xong topbar rồi chèn tab vào sau logo.
function tabScript(activePath: string): string {
  const tabs = SWAGGER_PAGES.map(({ name, path }) => {
    const current = path === activePath ? ' aria-current="page"' : '';
    return `<a href="/api/v1/${path}"${current}>${name}</a>`;
  }).join('');
  const nav = JSON.stringify(`<nav class="role-tabs">${tabs}</nav>`);

  return `new MutationObserver((_, observer) => {
    const logo = document.querySelector('.topbar-wrapper a');
    if (!logo) return;
    observer.disconnect();
    logo.insertAdjacentHTML('afterend', ${nav});
  }).observe(document.body, { childList: true, subtree: true });`;
}

// Thứ tự nhóm: Authentication, RBAC, rồi các nhóm còn lại theo bảng chữ cái.
// Hàm được chuyển thành chuỗi để chạy trên trình duyệt nên không dùng biến bên ngoài.
function sortTags(a: string, b: string): number {
  const rank = (tag: string) =>
    tag === 'Authentication' ? 0 : tag.endsWith('RBAC') ? 1 : 2;
  return rank(a) - rank(b) || a.localeCompare(b);
}

function filterByTags(
  document: OpenAPIObject,
  tagPrefixes: string[],
): OpenAPIObject {
  const paths: OpenAPIObject['paths'] = {};

  for (const [path, pathItem] of Object.entries(document.paths)) {
    const operations = Object.entries(pathItem).filter(
      ([, operation]: [string, { tags?: string[] }]) =>
        operation.tags?.some((tag) =>
          tagPrefixes.some((prefix) => tag.startsWith(prefix)),
        ),
    );
    if (operations.length > 0) {
      paths[path] = Object.fromEntries(operations);
    }
  }

  return { ...document, paths };
}

/** Mount các trang Swagger và trả về đường dẫn của từng trang để log. */
export function setupSwagger(app: INestApplication) {
  for (const { path, title, tagPrefixes } of SWAGGER_PAGES) {
    const config = new DocumentBuilder()
      .setTitle(title)
      .setDescription('Tài liệu API cho backend Helpcenter.')
      .setVersion('1.0')
      .addCookieAuth('helpcenter.sid')
      .build();

    SwaggerModule.setup(
      path,
      app,
      () =>
        filterByTags(SwaggerModule.createDocument(app, config), tagPrefixes),
      {
        useGlobalPrefix: true,
        customSiteTitle: title,
        customCss: TAB_CSS,
        customJsStr: tabScript(path),
        // Ẩn mục Schemas vì nó liệt kê DTO của cả hai vai trò.
        swaggerOptions: { tagsSorter: sortTags, defaultModelsExpandDepth: -1 },
      },
    );
  }

  return SWAGGER_PAGES.map(({ name, path }) => ({
    name,
    path: `/api/v1/${path}`,
  }));
}
