// The program lives in s.mjs: Node strips types from this .ts file at
// every start, and that cost grows with the file, so main.ts stays a
// one-line import and the timed code avoids the type-stripping pass.
import "./s.mjs";
