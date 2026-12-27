"""scripts/merge_refresh_pr.sh merges the weekly refresh only after a green CI run (a red one reached main on 2026-12-27)."""
import os
import subprocess

import pytest

from pipeline import common as c


@pytest.mark.parametrize(("conclusion", "code", "merged"), [("success", 0, True), ("failure", 1, False), ("", 1, False)])
def test_merges_only_on_green_ci(tmp_path, conclusion, code, merged):
    log = tmp_path / "calls"
    gh = tmp_path / "gh"
    gh.write_text(f'#!/bin/sh\necho "$@" >> "{log}"\nif [ "$1 $2" = "run list" ]; then echo "{conclusion}"; fi\n')
    gh.chmod(0o755)
    env = {**os.environ, "PATH": f"{tmp_path}:{os.environ['PATH']}", "CI_POLL_SECONDS": "0", "CI_POLL_TRIES": "2"}
    run = subprocess.run(["sh", str(c.ROOT / "scripts/merge_refresh_pr.sh"), "refresh/auto", "abc"], env=env, capture_output=True, text=True)
    calls = log.read_text()
    assert run.returncode == code, run.stderr
    assert ("pr merge refresh/auto --merge --match-head-commit abc" in calls) is merged
    assert ("workflow run deploy.yml" in calls) is merged
