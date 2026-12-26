#!/bin/sh
# Disposable Linux browser for the offline experiment. No mount of HOME, cwd,
# DSH state or host /tmp. Keep the Chromium sandbox and Playwright's pipe.
set -eu
exec /usr/bin/timeout --kill-after=2 45 /usr/bin/bwrap \
  --die-with-parent --new-session --unshare-all --hostname iui-lab \
  --clearenv --setenv HOME /tmp/home --setenv LANG C.UTF-8 \
  --ro-bind /usr/lib /usr/lib --symlink usr/lib /lib --symlink usr/lib /lib64 \
  --ro-bind /usr/share/fonts /usr/share/fonts --ro-bind /etc/fonts /etc/fonts \
  --ro-bind-try /usr/share/fontconfig /usr/share/fontconfig \
  --ro-bind-try /var/cache/fontconfig /var/cache/fontconfig \
  --proc /proc --dev /dev --tmpfs /tmp --dir /tmp/home --chdir /tmp \
  -- /usr/lib/chromium/chromium "$@"
