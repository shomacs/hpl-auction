#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'require("node:sqlite")' 2>/dev/null; then
  echo "Install Node.js 24 or newer, then reopen this file. The standalone HTML works without Node."
  exit 1
fi
echo 'The demo will open first. For a shared auction, open the shared address and sign in under Viewer with the key shown below. Press Ctrl+C to stop.'
(sleep 2; open "http://127.0.0.1:8040/?demo") &
exec node local.mjs
