# version

## Variables

### VERSION

```ts
const VERSION: string = "1.29.0";
```

Defined in: packages/core/src/version.ts:5

Package version, kept as a constant (no runtime `package.json` lookup) for ESM/JSR compatibility.
A unit test asserts it matches `package.json`.
