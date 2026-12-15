# Connect to MCP (GLOW Ops partner MCP)

GLOW Ops exposes a read-only Model Context Protocol (MCP) endpoint for AI agents
and automation tools. Access is scoped to the businesses on your partner account.

## Endpoint

- URL: `https://getglowop.com/mcp` (also shown in Settings → Connect to MCP)
- Transport: streamable HTTP JSON-RPC
- Auth header: `Authorization: Bearer gow_mcp_…`

The full MCP key is shown once when it is created. Existing keys are listed in
Settings → Connect to MCP and can be revoked there.

## Client config

```json
{
  "mcpServers": {
    "glowops": {
      "url": "https://getglowop.com/mcp",
      "headers": { "Authorization": "Bearer gow_mcp_YOUR_KEY" }
    }
  }
}
```

## Tools

| Tool | What it returns |
| --- | --- |
| `glowops_list_businesses` | Client businesses on this partner account |
| `glowops_fleet_summary` | Portfolio rollup: devices, GLOW Score, calls, carbon and water |
| `glowops_list_groups` | Device groups for a business |
| `glowops_list_devices` | Device rows for a business (optional filters) |
| `glowops_get_device` | One device's record and call |
| `glowops_score_device` | Score a pasted or hypothetical device with GLOW Ops rules |

## Steps

1. Open Settings → Connect to MCP and copy the endpoint/config.
2. Replace `gow_mcp_YOUR_KEY` with an active key (shown once when created).
3. Add the server entry to your MCP client and run `tools/list` to confirm access.
4. Revoke the key in Settings if the client no longer needs access.
