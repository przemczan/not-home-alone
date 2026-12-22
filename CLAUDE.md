# NotHomeAlone: project guidance

How to build and run the checks is in the [README](README.md#develop); the docs are in
[docs](docs/README.md).

## UI of the mobile app

- Before you design, build or review a screen of `apps/mobile`, read the
  [UI guidelines](docs/mobile-app/ui-guidelines.md) and follow them. Go through their checklist
  before you finish.
- A change that needs a rule broken changes the guidelines first, not only the screen.

## Tests

- Keep every test quick: well under a second, since the suite runs thousands of them in parallel.
- Write only the tests that are needed: one for each critical path and the edge cases that matter.
  Fewer, sharper tests keep the suite fast and easy to maintain.
- Prefer a small fixture and a sample of cases to an exhaustive scan or a large fixture, whenever
  the sample proves the same thing. Run one full check at most, where only the full check proves
  what the test is for.
- Fix a slow test by making it do less work, not by raising its timeout.
