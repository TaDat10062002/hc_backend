import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query('BEGIN READ ONLY');
  const queries = {
    objects: `SELECT c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m','S') ORDER BY c.relkind, c.relname`,
    tables: `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relname IN ('users','tenants','_prisma_migrations')`,
    columns: `SELECT table_name, column_name, data_type, udt_name, is_nullable FROM information_schema.columns WHERE table_schema=current_schema() AND table_name IN ('users','tenants') ORDER BY table_name, ordinal_position`,
    constraints: `SELECT c.relname AS table_name, con.conname, pg_get_constraintdef(con.oid) AS definition FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relname IN ('users','tenants')`,
    policies: `SELECT tablename, policyname, permissive, roles, cmd, qual, with_check FROM pg_policies WHERE schemaname=current_schema() AND tablename IN ('users','tenants')`,
    indexes: `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname=current_schema() ORDER BY tablename, indexname`,
    triggers: `SELECT event_object_table, trigger_name, action_timing, event_manipulation, action_statement FROM information_schema.triggers WHERE trigger_schema=current_schema() ORDER BY event_object_table, trigger_name`,
  };
  for (const [name, query] of Object.entries(queries)) {
    console.log(
      JSON.stringify({ name, rows: (await client.query(query)).rows }),
    );
  }
  const exists = await client.query(
    "SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present",
  );
  if (exists.rows[0].present) {
    console.log(
      JSON.stringify({
        name: 'migrations',
        rows: (
          await client.query(
            'SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at',
          )
        ).rows,
      }),
    );
  }
  await client.query('ROLLBACK');
} catch (error) {
  console.error(
    `Database metadata inspection failed: ${error.code ?? 'connection error'}`,
  );
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
