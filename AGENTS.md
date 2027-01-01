## Deploy

In this repository, an explicit request to `deploy` authorizes the following steps without a separate push skill or confirmation.

1. Review and commit any pending changes on the current branch.
2. Fetch `origin/main` and update local `main`, using its existing worktree if it has one. Merge the starting branch into `main` unless it was already `main`. Prefer a fast-forward.
3. Run `python3 tests/site-budget.py` on the merged tree, then push `main` with `git push origin main`. Never force-push.
4. Verify that `origin/main` matches local `main` and report the commit. The push triggers the production deployment workflow.
