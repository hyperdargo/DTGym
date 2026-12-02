#!/usr/bin/env bash
# Publishes a release APK plus the /downloads/version.json manifest that installed apps check on
# launch (in-app auto-update). The APK goes first, then the manifest, so the manifest never points
# at a file that is not there yet. The APK must be signed with the same key as earlier releases.
#
# Usage: deploy/publish-apk.sh <ssh-target> "<release notes>" [ssh options...]
#   e.g. deploy/publish-apk.sh me@my-server "Bug fixes" -i ~/.ssh/key -o IdentitiesOnly=yes
set -euo pipefail

target="${1:?ssh target, e.g. user@host}"
notes="${2:-}"
shift 2 || shift $#
ssh_opts=("$@")

root="$(cd "$(dirname "$0")/.." && pwd)"
apk="$root/apps/android/app/build/outputs/apk/release/app-release.apk"
gradle="$root/apps/android/app/build.gradle.kts"
[ -f "$apk" ] || { echo "Build the release APK first (assembleRelease)." >&2; exit 1; }
# Never publish a build that talks to a development server (1.4.7 shipped with http://10.0.2.2:4000).
node "$root/scripts/apk-url-check.mjs" "$apk" || { echo "Not published." >&2; exit 1; }

code="$(grep -oE 'versionCode = [0-9]+' "$gradle" | grep -oE '[0-9]+')"
name="$(grep -oE 'versionName = "[^"]+"' "$gradle" | cut -d'"' -f2)"
sha="$(sha256sum "$apk" | cut -d' ' -f1)"
manifest="$(mktemp)"
trap 'rm -f "$manifest"' EXIT
node -e 'process.stdout.write(JSON.stringify({versionCode:+process.argv[1],versionName:process.argv[2],file:"DTGym.apk",sha256:process.argv[3],notes:process.argv[4]})+"\n")' \
  "$code" "$name" "$sha" "$notes" > "$manifest"

scp -q "${ssh_opts[@]}" "$apk" "$target:dtgym-data/downloads/DTGym.apk.new"
scp -q "${ssh_opts[@]}" "$manifest" "$target:dtgym-data/downloads/version.json.new"
ssh "${ssh_opts[@]}" "$target" "cd dtgym-data/downloads && [ \"\$(sha256sum DTGym.apk.new | cut -d' ' -f1)\" = '$sha' ] && mv DTGym.apk.new DTGym.apk && mv version.json.new version.json"
echo "Published DTGym $name (code $code), sha256 $sha"
