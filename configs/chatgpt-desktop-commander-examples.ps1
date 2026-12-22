# POP AI GAME STUDIO V2.2.0 — PowerShell Examples for ChatGPT + Desktop Commander
# All commands run locally on 127.0.0.1:4577 and return structured JSON.
# Replace <STUDIO_INSTALL_DIR> or run directly from your POP AI GAME STUDIO folder.

$StudioCli = if ($PSScriptRoot) { Join-Path $PSScriptRoot '..\POP_STUDIO_CLI.bat' } else { '<STUDIO_INSTALL_DIR>\POP_STUDIO_CLI.bat' }

# 1. Start Studio Server (headless/no-window) if not running
& $StudioCli start

# 2. Provision scoped DPAPI-protected token for ChatGPT (one-time)
& $StudioCli init-token --agent agent_chatgpt

# 3. Check Studio & MCP Status
& $StudioCli status

# 4. Create a new 2D or 3D Game Project
& $StudioCli create --name "Village Quest" --dimension 2D --template tpl_empty_2d

# 5. Generate a Fantasy Village World using World Studio
& $StudioCli call world_generate --json '{"projectId":"proj_xxx","biome":"village","size":"small","seed":42}'

# 6. Run Automated Playtest (Edge headless + FPS + Error Check)
& $StudioCli playtest --project proj_xxx

# 7. Capture Real Screenshot & Export Standalone Web Game
& $StudioCli screenshot --project proj_xxx --view game
& $StudioCli export --project proj_xxx
