#!/usr/bin/env bash
set -euo pipefail

if command -v npx >/dev/null 2>&1; then
	npx skills@latest add backnotprop/pstack
	npx skills@latest add emilkowalski/skills
else
	PLUGINS_DIR="${HOME}/.gemini/config/plugins"
	mkdir -p "${PLUGINS_DIR}"
	if [ ! -d "${PLUGINS_DIR}/pstack" ]; then
		git clone --depth 1 https://github.com/backnotprop/pstack "${PLUGINS_DIR}/pstack"
	fi
	if [ ! -d "${PLUGINS_DIR}/emil" ]; then
		git clone --depth 1 https://github.com/emilkowalski/skills "${PLUGINS_DIR}/emil"
		cp "${PLUGINS_DIR}/emil/.claude-plugin/plugin.json" "${PLUGINS_DIR}/emil/plugin.json"
	fi
	echo "Installed pstack and emil plugins into ${PLUGINS_DIR}"
fi
