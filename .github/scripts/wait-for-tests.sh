#!/usr/bin/env bash
# Waits for the "Master Build & Test" run of the commit in GITHUB_SHA, and fails unless it passed.
# Writes the run's id to GITHUB_OUTPUT as run-id. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

runs="repos/$GITHUB_REPOSITORY/actions/workflows/master.yml/runs?head_sha=$GITHUB_SHA&per_page=1"
missing=0

while true; do
    # The newest run for this commit: "<id> <status> <conclusion> <url>", or nothing
    run=$(gh api "$runs" --jq '.workflow_runs[0] // empty | "\(.id) \(.status) \(.conclusion) \(.html_url)"')

    if [ -z "$run" ]; then
        # Just after a merge, the run may not have been created yet
        missing=$((missing + 1))
        if [ "$missing" -ge 10 ]; then
            echo "::error::No test run found for commit $GITHUB_SHA. Start \"Master Build & Test\", then deploy again."
            exit 1
        fi
    else
        read -r id status conclusion url <<< "$run"
        if [ "$status" = "completed" ]; then
            if [ "$conclusion" != "success" ]; then
                echo "::error::Not deployed: the tests for this commit ended with \"$conclusion\". See $url. If they pass on a re-run, deploy again."
                exit 1
            fi
            echo "The tests passed: $url"
            echo "run-id=$id" >> "$GITHUB_OUTPUT"
            exit 0
        fi
        echo "The tests are $status: $url"
    fi
    sleep "${POLL_SECONDS:-20}"
done
