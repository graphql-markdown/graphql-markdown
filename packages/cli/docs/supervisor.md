# supervisor

Thin parent process for `--watch`.

The parent re-runs the same command as a child, which runs the watch loop.
Inputs that cannot be reloaded in-process (JS config, formatter modules...)
make the child exit with [RESTART\_EXIT\_CODE](#restart_exit_code); the parent then starts a
new child. When the child crashes, the parent watches the paths the child
reported and starts it again on the next change, so a broken config never
causes a crash loop.

## Interfaces

### SupervisorOptions

Defined in: cli/src/watch/supervisor.ts:47

Options of [superviseWatch](#supervisewatch); the defaults re-run the current process.

#### Properties

##### argv?

```ts
argv?: string[];
```

Defined in: cli/src/watch/supervisor.ts:51

Full `process.argv`: the first entry (the executable) is dropped.

##### env?

```ts
env?: ProcessEnv;
```

Defined in: cli/src/watch/supervisor.ts:52

##### execArgv?

```ts
execArgv?: string[];
```

Defined in: cli/src/watch/supervisor.ts:49

##### execPath?

```ts
execPath?: string;
```

Defined in: cli/src/watch/supervisor.ts:48

##### spawn?

```ts
spawn?: {
  (command, options?): ChildProcessWithoutNullStreams;
  (command, options): ChildProcessByStdio<Writable, Readable, Readable>;
  (command, options): ChildProcessByStdio<Writable, Readable, null>;
  (command, options): ChildProcessByStdio<Writable, null, Readable>;
  (command, options): ChildProcessByStdio<null, Readable, Readable>;
  (command, options): ChildProcessByStdio<Writable, null, null>;
  (command, options): ChildProcessByStdio<null, Readable, null>;
  (command, options): ChildProcessByStdio<null, null, Readable>;
  (command, options): ChildProcessByStdio<null, null, null>;
  (command, options): ChildProcess;
  (command, args?, options?): ChildProcessWithoutNullStreams;
  (command, args, options): ChildProcessByStdio<Writable, Readable, Readable>;
  (command, args, options): ChildProcessByStdio<Writable, Readable, null>;
  (command, args, options): ChildProcessByStdio<Writable, null, Readable>;
  (command, args, options): ChildProcessByStdio<null, Readable, Readable>;
  (command, args, options): ChildProcessByStdio<Writable, null, null>;
  (command, args, options): ChildProcessByStdio<null, Readable, null>;
  (command, args, options): ChildProcessByStdio<null, null, Readable>;
  (command, args, options): ChildProcessByStdio<null, null, null>;
  (command, args, options): ChildProcess;
};
```

Defined in: cli/src/watch/supervisor.ts:53

###### Call Signature

```ts
(command, options?): ChildProcessWithoutNullStreams;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options?

`SpawnOptionsWithoutStdio`

###### Returns

`ChildProcessWithoutNullStreams`

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<Writable, Readable, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioPipe`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `Readable`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<Writable, Readable, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioPipe`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `Readable`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<Writable, null, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioNull`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `null`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<null, Readable, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioPipe`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `Readable`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<Writable, null, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioNull`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `null`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<null, Readable, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioPipe`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `Readable`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<null, null, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioNull`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `null`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcessByStdio<null, null, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioNull`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `null`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(command, options): ChildProcess;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### options

`SpawnOptions`

###### Returns

`ChildProcess`

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args?,
   options?
): ChildProcessWithoutNullStreams;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args?

readonly `string`[]

List of string arguments.

###### options?

`SpawnOptionsWithoutStdio`

###### Returns

`ChildProcessWithoutNullStreams`

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<Writable, Readable, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioPipe`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `Readable`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<Writable, Readable, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioPipe`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `Readable`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<Writable, null, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioNull`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `null`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<null, Readable, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioPipe`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `Readable`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<Writable, null, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioPipe`, `StdioNull`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`Writable`, `null`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<null, Readable, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioPipe`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `Readable`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<null, null, Readable>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioNull`, `StdioPipe`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `null`, `Readable`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcessByStdio<null, null, null>;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptionsWithStdioTuple`&lt;`StdioNull`, `StdioNull`, `StdioNull`&gt;

###### Returns

`ChildProcessByStdio`&lt;`null`, `null`, `null`&gt;

###### Since

v0.1.90

###### Call Signature

```ts
(
   command,
   args,
   options
): ChildProcess;
```

The `child_process.spawn()` method spawns a new process using the given `command`, with command-line arguments in `args`. If omitted, `args` defaults
to an empty array.

**If the `shell` option is enabled, do not pass unsanitized user input to this**
**function. Any input containing shell metacharacters may be used to trigger**
**arbitrary command execution.**

A third argument may be used to specify additional options, with these defaults:

```js
const defaults = {
  cwd: undefined,
  env: process.env,
};
```

Use `cwd` to specify the working directory from which the process is spawned.
If not given, the default is to inherit the current working directory. If given,
but the path does not exist, the child process emits an `ENOENT` error
and exits immediately. `ENOENT` is also emitted when the command
does not exist.

Use `env` to specify environment variables that will be visible to the new
process, the default is `process.env`.

`undefined` values in `env` will be ignored.

Example of running `ls -lh /usr`, capturing `stdout`, `stderr`, and the
exit code:

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
const ls = spawn("ls", ["-lh", "/usr"]);

ls.stdout.on("data", (data) => {
  console.log(`stdout: ${data}`);
});

ls.stderr.on("data", (data) => {
  console.error(`stderr: ${data}`);
});

const [code] = await once(ls, "close");
console.log(`child process exited with code ${code}`);
```

Example: A very elaborate way to run `ps ax | grep ssh`

```js
import { spawn } from "node:child_process";
const ps = spawn("ps", ["ax"]);
const grep = spawn("grep", ["ssh"]);

ps.stdout.on("data", (data) => {
  grep.stdin.write(data);
});

ps.stderr.on("data", (data) => {
  console.error(`ps stderr: ${data}`);
});

ps.on("close", (code) => {
  if (code !== 0) {
    console.log(`ps process exited with code ${code}`);
  }
  grep.stdin.end();
});

grep.stdout.on("data", (data) => {
  console.log(data.toString());
});

grep.stderr.on("data", (data) => {
  console.error(`grep stderr: ${data}`);
});

grep.on("close", (code) => {
  if (code !== 0) {
    console.log(`grep process exited with code ${code}`);
  }
});
```

Example of checking for failed `spawn`:

```js
import { spawn } from "node:child_process";
const subprocess = spawn("bad_command");

subprocess.on("error", (err) => {
  console.error("Failed to start subprocess.");
});
```

Certain platforms (macOS, Linux) will use the value of `argv[0]` for the process
title while others (Windows, SunOS) will use `command`.

Node.js overwrites `argv[0]` with `process.execPath` on startup, so `process.argv[0]` in a Node.js child process will not match the `argv0` parameter passed to `spawn` from the parent. Retrieve
it with the `process.argv0` property instead.

If the `signal` option is enabled, calling `.abort()` on the corresponding `AbortController` is similar to calling `.kill()` on the child process except
the error passed to the callback will be an `AbortError`:

```js
import { spawn } from "node:child_process";
const controller = new AbortController();
const { signal } = controller;
const grep = spawn("grep", ["ssh"], { signal });
grep.on("error", (err) => {
  // This will be called with err being an AbortError if the controller aborts
});
controller.abort(); // Stops the child process
```

###### Parameters

###### command

`string`

The command to run.

###### args

readonly `string`[]

List of string arguments.

###### options

`SpawnOptions`

###### Returns

`ChildProcess`

###### Since

v0.1.90

## Variables

### FAILURE\_EXIT\_CODE

```ts
const FAILURE_EXIT_CODE: 1 = 1;
```

Defined in: cli/src/watch/supervisor.ts:38

Exit code of a child whose first run failed. The supervisor waits for a
change of the reported paths, then starts a new child.

---

### RESTART\_EXIT\_CODE

```ts
const RESTART_EXIT_CODE: 75 = 75;
```

Defined in: cli/src/watch/supervisor.ts:32

Exit code of a child asking to be started again. 75 is `EX_TEMPFAIL` from
`sysexits.h` ("try again"); no Node.js error uses it.

---

### WATCH\_CHILD\_ENV

```ts
const WATCH_CHILD_ENV: "GRAPHQL_MARKDOWN_WATCH_CHILD" =
  "GRAPHQL_MARKDOWN_WATCH_CHILD";
```

Defined in: cli/src/watch/supervisor.ts:19

Set to `1` in the environment of the child process that runs the watch loop.

---

### WATCH\_RESTART\_ENV

```ts
const WATCH_RESTART_ENV: "GRAPHQL_MARKDOWN_WATCH_RESTARTED" =
  "GRAPHQL_MARKDOWN_WATCH_RESTARTED";
```

Defined in: cli/src/watch/supervisor.ts:26

Set to `1` in the environment of every child started after the first one,
whether it follows a restart request or a crash. The child uses it to skip
the telemetry of the first run, which the first child already sent.

## Functions

### superviseWatch()

```ts
function superviseWatch(options?): Promise<number>;
```

Defined in: cli/src/watch/supervisor.ts:68

Runs the current command as a supervised child and keeps it alive across
restart requests and crashes, until a signal asks it to stop.

#### Parameters

##### options?

[`SupervisorOptions`](#supervisoroptions) = `{}`

Process to re-run; defaults to the current one.

#### Returns

`Promise`&lt;`number`&gt;

The exit code of the parent: 0 after a stop, else the child's.
