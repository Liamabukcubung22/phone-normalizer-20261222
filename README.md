# phone-normalizer-20261222

[![make.fun · u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Liamabukcubung22/phone-normalizer-20261222/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Liamabukcubung22/phone-normalizer-20261222/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

Entry for the make.fun bounty "Fastest Phone Normalizer": read messy
international phone numbers, one per line, and write each in E.164 form
(or `INVALID`), as fast as possible.

`main.ts` (Node 22, standard library only) is a one-line import of
`s.mjs`, because Node strips types from a `.ts` file at every start and
that cost grows with the file. The program reads the single file in
`/input` and writes answers to the matching file in `/output`. It makes
one pass over the input bytes with no per-line strings: a byte-class
table sorts each byte into digit, noise, `+`, extension-tail start or
line end; digits collect into a small reusable array; an extension tail
(`x`, `ext`, `ext.`, `extension`, `#`, then 1-6 digits) is validated and
dropped; and at each line end the digits are read by the seven steps of
the rules — international prefix (`+`, `00`, `011`, bare ten-digit North
American, or bare calling code), one of the 46 calling codes (packed
lookup by numeric value, trunk flag and national-length mask in one
integer), one trunk `0` dropped where the table gives one, Italy's
leading `0` kept — and the answer is written straight into the output
buffer. Local `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` environment
variables override the grader directories for testing.

Validated byte-for-byte against all four public examples in the kit
(including the 52,000-line practice test) and against an independent
implementation of the seven steps on 60,000 generated lines mixing
every prefix form, trunk zeros, extensions, bad characters and length
edges, with no mismatches.

## Run it

```sh
mkdir -p /tmp/in /tmp/out
printf '+44 (0)20 7946 0958 x12\n555-0199\n' > /tmp/in/t.in
MAKEFUN_INPUT_DIR=/tmp/in MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
cat /tmp/out/t.out
# +442079460958
# INVALID
```

MIT licensed; see `LICENSE`.
