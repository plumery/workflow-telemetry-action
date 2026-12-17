# workflow-telemetry-action

A GitHub Action that tracks a job's:

- steps (as a trace chart)
- resource metrics: CPU, memory, network I/O, disk I/O and disk usage
- process executions (Ubuntu runners only)

It writes the results to the job summary and, for pull request runs, can also post them as a PR comment.

All charts are [Mermaid](https://mermaid.js.org/) diagrams that GitHub draws itself. The action sends nothing to third-party services and needs no subscription, so it works in private repositories.

Collected metrics:

- CPU load (user and system), in percent
- Memory usage (used and free), in MB
- Network I/O (read and write), in MB per sample
- Disk I/O (read and write), in MB per sample
- Disk usage (used and free), in MB

Each metric chart is a Mermaid `xychart-beta` line chart. Each series is reduced to at most 100 points by averaging consecutive samples, which keeps long jobs within Mermaid's size limits. The x-axis shows the time since the first sample, in seconds or minutes.

The process trace needs the bundled eBPF tracer to load on the runner's kernel. The bundled tracer (a prebuilt 2022 binary) does not load on current GitHub-hosted runners: on both `ubuntu-24.04` and `ubuntu-latest` (Ubuntu 26.04, kernel 7.0) it fails with `libbpf: failed to find valid kernel BTF`. The report then shows a short note instead of the chart, and the metric charts and step trace are unaffected. Restoring the process trace needs the tracer rebuilt against a current libbpf.

The process trace shows each process's name, start time, duration, finish time and exit status (failures in red). The optional process trace table also lists the id, parent id, user id, exit code, file name and arguments.

### Example output

![Step Trace Example](/images/step-trace-example.png)

```mermaid
%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "#e41a1c,#ff7f00"}}}}%%
xychart-beta
  title "CPU Load (%)"
  x-axis "Time (s)" 0 --> 90
  y-axis "Load (%)" 0 --> 100
  line [4, 6, 98, 99, 97, 98, 99, 12, 5, 4]
  line [1, 2, 1, 1, 2, 1, 1, 3, 1, 1]
```

Legend: User (red), System (orange)

![Process Trace Example](/images/proc-trace-example.png)

## Usage

Add the step before the steps you want to track:

```yaml
permissions:
  actions: read          # needed to find the current job
  contents: read
  # pull-requests: write # only if comment_on_pr is true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Collect Workflow Telemetry
        uses: plumery/workflow-telemetry-action@v1
        with:
          comment_on_pr: false
```

The `@v1` tag exists only after a maintainer creates it. Until then, pin a branch or a commit SHA.

## Inputs

| Input                        | Default | Description
|------------------------------|---------|---
| `github_token`               | `${{ github.token }}` | Token used to read the current job's steps (and to comment on the PR).
| `metric_frequency`           | `5`     | Metric collection interval in seconds.
| `proc_trace_min_duration`    | `-1`    | Only trace processes that ran at least this many milliseconds. `-1` disables the filter.
| `proc_trace_sys_enable`      | `false` | Also trace common system processes (`aws`, `cat`, `sed`, ...).
| `proc_trace_chart_show`      | `true`  | Show traced processes in the process trace chart.
| `proc_trace_chart_max_count` | `100`   | Maximum number of processes in the process trace chart.
| `proc_trace_table_show`      | `false` | Show the process trace table with full command lines. Warning: GitHub does not mask secrets passed as process arguments.
| `comment_on_pr`              | `true`  | Post the results as a PR comment when the run is triggered by a pull request. Needs `pull-requests: write`.
| `job_summary`                | `true`  | Write the results to the [job summary](https://github.blog/2022-05-09-supercharging-github-actions-with-job-summaries/).
| `save_charts`                | `true`  | Include the CPU, memory, network and disk charts. Set to `false` to show only the step and process traces.
| `theme`                      | `light` | Deprecated and has no effect. GitHub draws Mermaid charts in the viewer's light or dark theme.

The action has no outputs.

## Development

```sh
npm ci
npm run all   # format check, lint, compile, test, bundle into dist/
```

Actions run from `dist/`, so commit the rebuilt `dist/` with every source change.

## Notice

This project is derived from [catchpoint/workflow-telemetry-action](https://github.com/catchpoint/workflow-telemetry-action) (formerly `runforesight/workflow-telemetry-action`), by way of the [step-security/workflow-telemetry-action](https://github.com/step-security/workflow-telemetry-action) fork. It is distributed under the Apache License 2.0; see [LICENSE](LICENSE).

Changes from the step-security version:

- Removed the StepSecurity subscription check (`validateSubscription`), which sent the repository name to `agent.api.stepsecurity.io` and failed runs in private repositories.
- Replaced the chart images rendered by `api.globadge.com` with Mermaid `xychart-beta` line charts in the job summary. Metric data no longer leaves GitHub.
- Added disk usage to the charts, and limited each chart to about 100 points per series.
- `save_charts` now turns the Mermaid metric charts on or off. `theme` no longer has any effect.
- The process tracer now also starts on Ubuntu releases newer than 22.04, using the Ubuntu 22 tracer build. When it records nothing (for example because the bundled eBPF tracer cannot load on the runner's kernel), the report says so and the tracer's error output goes to the action log.
- Removed the StepSecurity release, audit, cherry-pick, review and scorecard workflows, and the `harden-runner` steps.
- Added unit tests for the chart rendering and a self-test workflow that runs the action under load.
