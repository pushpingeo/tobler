# Spike: Tobler's screen inside a Cloudflare Worker (4 Dec 2026)

Throwaway, on this branch only; never merged as is, never deployed without Rob's go. Question: can the sealed screen
(`js/core.js`, the six stages) run in a Worker, for MCP? Findings: `claude/mcp-contract-and-spike-2026-12-04.md` in the
claude.ai project.

- `src/index.js`: a Worker that runs one replay site's screen (POST /screen {"site":"R1"}); files from static assets
  (`./prep.sh` copies catalogue, skills, data/ref and the sites' boundaries, never `expected.json`); model faked.
- `measure.mjs`: the same run in Node, for CPU time and peak heap (a Worker can't time its own CPU).
- `.github/workflows/spike-worker-run.yml`: both, with the network and the atlas on, on a push to this branch.

