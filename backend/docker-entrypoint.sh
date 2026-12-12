#!/bin/sh
set -eu

# Render mounts its persistent model cache after image initialization. Correct
# the mounted directory's ownership before dropping privileges to the app user.
if [ "$(id -u)" -eq 0 ]; then
  mkdir -p /var/cache/huggingface /var/cache/torch
  chown voxflow:voxflow /var/cache /var/cache/huggingface /var/cache/torch
  exec gosu voxflow:voxflow "$@"
fi

exec "$@"
