#!/bin/sh
set -eu

release_metadata=$1
packaged_release_metadata=$2

if ! version=$(/usr/bin/plutil -extract version raw -o - "$release_metadata") ||
    ! build=$(/usr/bin/plutil -extract build raw -o - "$release_metadata"); then
    printf '%s\n' 'error: Unable to read version and build from the repository release.json.' >&2
    exit 1
fi

if [ "${MARKETING_VERSION:-}" != "$version" ] || [ "${CURRENT_PROJECT_VERSION:-}" != "$build" ]; then
    printf 'error: iOS Release version/build is %s/%s but release.json requires %s/%s. Run npm run version:sync from the repository root and check for Xcode build-setting overrides.\n' \
        "${MARKETING_VERSION:-unset}" "${CURRENT_PROJECT_VERSION:-unset}" "$version" "$build" >&2
    exit 1
fi

if [ ! -f "$packaged_release_metadata" ] ||
    ! /usr/bin/cmp -s "$release_metadata" "$packaged_release_metadata"; then
    printf '%s\n' 'error: iOS release assets are missing or differ from release.json. Run npm run build && npx cap sync ios from the repository root, then rebuild.' >&2
    exit 1
fi
