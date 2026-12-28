# Coordinator guide

For the main thread. Read this when resuming, along with `docs/tasks/BOARD.md`.

## Running a task

1. Check that its dependencies are merged, then fetch `origin/main`.
2. Create the worktree: `git worktree add --no-track .claude/worktrees/t0x -b t0x-<name> origin/main`. Don't use the Agent tool's own worktree option: it removes unchanged worktrees, and a builder changes nothing while planning.
3. Spawn a `builder` agent with the task ID, worktree path, branch and attribution lines. If that agent type isn't available, use `general-purpose` and tell it to follow `.claude/agents/builder.md`.
4. Review its plan against the docs. Answer what they settle and ask David the rest. Reply to the same agent with `SendMessage`.
5. Review the PR: read the diff, run the tests, check each "done when" item and CI. Send problems back to the same builder.
6. Tell David it's ready to merge, with a short summary of what to look at.
7. After the merge, update the board and remove the worktree and branch.

Run at most three builders at once.

## Ask David about

- anything that changes a decision or the brief's scope
- new services, accounts or notable dependencies
- conflicts between documents

Record each answer in `design-decisions.md` or `architecture.md` before passing it on.

## Direct commits to `main`

Only for `docs/`, `CLAUDE.md` and `.claude/`. Everything else goes through a PR.
