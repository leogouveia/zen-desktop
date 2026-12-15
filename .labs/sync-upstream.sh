#!/usr/bin/env bash
# Rebases the Zen Labs branches onto a newer Zen release.
#
#   feat/search-engines-sync  ->  <new tag>        (feature branch, also the upstream PR branch)
#   labs                      ->  feat (rebased)   (feature + overlay + workflows)
#
# Run from a full clone whose "origin" is the fork. Env:
#   TARGET_TAG     upstream tag to move to (default: latest upstream release)
#   DRY_RUN=1      push to scratch branches (labs-sync-test*) instead of the real ones, skip the advance-only guard
#   UPSTREAM_URL / UPSTREAM_REPO  where to fetch tags / read the latest release (defaults: zen-browser/desktop)
# Emits (to $GITHUB_OUTPUT or stdout): result=up-to-date|already-released|synced|conflict, base, target, stage, conflicts
set -euo pipefail

UPSTREAM_URL=${UPSTREAM_URL:-https://github.com/zen-browser/desktop.git}
UPSTREAM_REPO=${UPSTREAM_REPO:-zen-browser/desktop}
TARGET_TAG=${TARGET_TAG:-}
DRY_RUN=${DRY_RUN:-0}
OUT=${GITHUB_OUTPUT:-/dev/stdout}
FEAT=feat/search-engines-sync

emit() { echo "$1=$2" >> "$OUT"; }
log() { echo "== $*" >&2; }

git checkout -q -B sync-labs origin/labs
base=$(tr -d '[:space:]' < .labs/base)
[ -n "$TARGET_TAG" ] || TARGET_TAG=$(gh api "repos/$UPSTREAM_REPO/releases/latest" --jq .tag_name)
target=$TARGET_TAG
emit base "$base"; emit target "$target"

if [ "$base" = "$target" ] && [ "$DRY_RUN" != 1 ]; then
  log "already based on $target"; emit result up-to-date; exit 0
fi

git remote get-url upstream >/dev/null 2>&1 && git remote set-url upstream "$UPSTREAM_URL" || git remote add upstream "$UPSTREAM_URL"
git fetch -q --no-tags upstream "refs/tags/$base:refs/tags/upstream-$base" "refs/tags/$target:refs/tags/upstream-$target"

if [ "$DRY_RUN" != 1 ]; then
  if ! git merge-base --is-ancestor "upstream-$base" "upstream-$target"; then
    echo "::error::Zen $target does not descend from the current base $base; refusing to move backwards"; exit 1
  fi
  if gh release view "$target-labs.1" >/dev/null 2>&1; then
    log "release $target-labs.1 already exists"; emit result already-released; exit 0
  fi
fi

old_feat=$(git rev-parse "origin/$FEAT")
old_labs=$(git rev-parse origin/labs)

conflict() {  # conflict <stage>
  local files; files=$(git diff --name-only --diff-filter=U | paste -sd, -)
  git rebase --abort || true
  git checkout -q sync-labs  # back to the labs checkout, which has .labs/base
  log "conflict while rebasing the $1 onto $target: $files"
  emit result conflict; emit stage "$1"; emit conflicts "$files"; exit 0
}

log "rebasing $FEAT: $base -> $target"
git checkout -q -B sync-feat "origin/$FEAT"
git rebase --onto "upstream-$target" "upstream-$base" sync-feat >&2 || conflict "feature branch"

log "rebasing labs on top of the new feature branch"
git checkout -q sync-labs
if git merge-base --is-ancestor "$old_feat" sync-labs; then
  git rebase --onto sync-feat "$old_feat" sync-labs >&2 || conflict "labs overlay"
else
  log "labs does not contain $FEAT; rebasing straight onto $target"
  git rebase --onto "upstream-$target" "upstream-$base" sync-labs >&2 || conflict "labs overlay"
fi

echo "$target" > .labs/base
git add .labs/base
git commit -q -m "labs: rebase onto Zen $target"

if [ "$DRY_RUN" = 1 ]; then
  log "dry run: pushing scratch branches only"
  git push -q --force origin sync-feat:labs-sync-test-feat sync-labs:labs-sync-test
else
  backup="backup/labs-${old_labs:0:7}"
  log "backing up the current labs to $backup"
  git push -q origin "$old_labs:refs/heads/$backup"
  git push -q --force-with-lease="$FEAT:$old_feat" origin "sync-feat:$FEAT"
  git push -q --force-with-lease="labs:$old_labs" origin sync-labs:labs
fi
emit result synced
log "done: $base -> $target"
