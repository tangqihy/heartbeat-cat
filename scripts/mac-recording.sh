#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../clients/windows"
[[ "$(uname -s)" == Darwin ]] || { echo '请在 Mac 上运行此脚本。' >&2; exit 1; }
unset HEARTBEAT_PET_SERVICE_ORIGIN ELECTRON_RUN_AS_NODE
export CSC_IDENTITY_AUTO_DISCOVERY=false
arch=$(node -p 'process.arch')
if [[ "$arch" == arm64 ]]; then dir=mac-arm64; else dir=mac; fi
app="$PWD/release/recording/$dir/猫盐.app"
if [[ ${1:-} == open ]]; then exec /usr/bin/open "$app"; fi
if /usr/bin/pgrep -f '猫盐[.]app/Contents/MacOS/猫盐($| )' >/dev/null; then
  echo '请先退出正在运行的猫盐，再重新构建。' >&2
  exit 1
fi
xcrun --find clang >/dev/null
npm ci
if [[ ${1:-} == --verify ]]; then npm test; else npm run build; fi
node scripts/mac-recording.cjs
/usr/bin/codesign --verify --deep --strict "$app"
if [[ ${1:-} != --verify ]]; then /usr/bin/open "$app"; fi
