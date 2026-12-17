$ErrorActionPreference = "Stop"

if (Get-Command npx -ErrorAction SilentlyContinue) {
	npx skills@latest add backnotprop/pstack
	npx skills@latest add emilkowalski/skills
} else {
	$pluginsDir = Join-Path $HOME ".gemini\config\plugins"
	New-Item -ItemType Directory -Force -Path $pluginsDir | Out-Null
	if (-not (Test-Path "$pluginsDir\pstack")) {
		git clone --depth 1 https://github.com/backnotprop/pstack "$pluginsDir\pstack"
	}
	if (-not (Test-Path "$pluginsDir\emil")) {
		git clone --depth 1 https://github.com/emilkowalski/skills "$pluginsDir\emil"
		Copy-Item -Force "$pluginsDir\emil\.claude-plugin\plugin.json" "$pluginsDir\emil\plugin.json"
	}
	Write-Host "Installed pstack and emil plugins into $pluginsDir"
}
