-- MCP keys: permission scope + account scope.
-- scopes: 'read' (read-only tools) or 'full' (all tools, including future writes)
-- account_scope: 'all' (every business on the partner account) or 'selected'
-- business_ids: comma-separated business ids when account_scope = 'selected'

alter table public.mcp_keys
  add column if not exists account_scope text not null default 'all';

alter table public.mcp_keys
  add column if not exists business_ids text not null default '';
