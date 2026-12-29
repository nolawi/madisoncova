"""The weekly refresh scripts: a new PR every time, merged only after a green CI run."""
import os
import subprocess

import pytest

from pipeline import common as c

GH = """#!/bin/sh
echo "$@" >> "{log}"
case "$1 $2" in
  "run list") echo "{conclusion}" ;;
  "pr view") echo "{merged}" ;;
  "pr list") [ ! -f "{log}.created" ] || echo 7 ;;
  "pr create") touch "{log}.created" ;;
esac
"""


def fake_gh(tmp_path, conclusion="success", merged="abc"):
    log = tmp_path / "calls"
    gh = tmp_path / "bin" / "gh"
    gh.parent.mkdir()
    gh.write_text(GH.format(log=log, conclusion=conclusion, merged=merged))
    gh.chmod(0o755)
    return log, {**os.environ, "PATH": f"{gh.parent}:{os.environ['PATH']}", "CI_POLL_SECONDS": "0", "CI_POLL_TRIES": "2"}


@pytest.mark.parametrize(("conclusion", "merged", "code", "deploys"), [
    ("success", "abc", 0, True),
    ("failure", "", 1, False),
    ("", "", 1, False),
    ("success", "old", 1, False),  # last week's PR: gh says merged, but this commit is not in it
])
def test_merges_only_on_green_ci(tmp_path, conclusion, merged, code, deploys):
    log, env = fake_gh(tmp_path, conclusion, merged)
    run = subprocess.run(["sh", str(c.ROOT / "scripts/merge_refresh_pr.sh"), "7", "refresh/auto", "abc"], env=env, capture_output=True, text=True)
    calls = log.read_text()
    assert run.returncode == code, run.stderr
    assert ("pr merge 7 --merge --match-head-commit abc" in calls) is (conclusion == "success")
    assert ("workflow run deploy.yml" in calls) is deploys


def test_opens_a_new_pr_when_last_weeks_is_merged(tmp_path):
    """`gh pr view <branch>` also finds merged PRs, so on 2026-12-28 no new PR was opened and nothing was merged."""
    log, env = fake_gh(tmp_path)
    script = (c.ROOT / "scripts/open_refresh_pr.sh").read_text()
    part = script[script.index("open_pr() {"):script.index("# PRs opened with GITHUB_TOKEN")]
    run = subprocess.run(["sh", "-eu", "-c", f'BR=refresh/auto\n{part}\necho "PR=$PR"'], env=env, capture_output=True, text=True)
    assert run.returncode == 0, run.stderr
    assert "PR=7" in run.stdout
    assert "pr create --base main --head refresh/auto" in log.read_text()
