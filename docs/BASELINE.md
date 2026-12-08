# Efficiency baseline

A reference point for later versions, as required by [ADR 0001](adr/0001-token-efficiency.md). It
records what the foundation costs; it is **not** a measurement of savings, which needs equivalent
tasks run with and without EVA.

## Method

```sh
npm ci
npm run build
npm run baseline
```

[`scripts/baseline.js`](../scripts/baseline.js) reads the package sizes from `npm pack --dry-run`.
For each command it starts `node dist/cli/bin.js` as a new process in the repository, discards one run
and times 30 more. The size is that of stdout in UTF-8 bytes, including the final newline.
`node -e ""` is measured the same way, to show how much of the time is Node.js starting.

## Results

Measured on 2026-12-08: Windows 11 x64, Node.js 24.12.0, sources of v0.1.0 after the package was
renamed to `evolve-anything`.

| Package  | Value        |
| -------- | ------------ |
| Packed   | 27,965 bytes |
| Unpacked | 91,947 bytes |
| Files    | 30           |

| Command                   | Response    | Median | Range      |
| ------------------------- | ----------- | ------ | ---------- |
| `node -e ""`              | -           | 33 ms  | 32–36 ms   |
| `eva version --json`      | 70 bytes    | 53 ms  | 50–69 ms   |
| `eva config --json`       | 262 bytes   | 53 ms  | 49–60 ms   |
| `eva doctor --json`       | 1,577 bytes | 263 ms | 254–285 ms |
| `eva scan --json` (error) | 104 bytes   | 52 ms  | 49–58 ms   |

## Limitations

- One machine and one session, with warm file system caches. Cold starts were not measured, and times
  on other systems will differ. Antivirus and other load were not controlled.
- Bytes are not tokens: the token count depends on the model's tokenizer, which was not measured.
- `config` responses grow with path lengths; the working directory here was 27 bytes long.
- `doctor` size and time depend on `PATH`: its length, the number of tools found and their paths.
- The sizes of human-readable output and of other error responses were not measured.
- Nothing enforces these values: no test or CI step fails if they grow.
