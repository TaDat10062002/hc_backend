export function stubResponse(action: string, permissions: string[]) {
  return { action, requiredPermissions: permissions, stub: true };
}
