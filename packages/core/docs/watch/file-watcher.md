# watch/file-watcher

Non-recursive file system watcher built on `node:fs`.

Parent directories are watched (atomic-rename saves replace the file) and
events are filtered by file name. Glob base directories are walked once and
every directory gets its own watcher, which keeps inotify usage bounded.

## Interfaces

### FileWatcher

Defined in: [packages/core/src/watch/file-watcher.ts:24](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L24)

#### Properties

##### close

```ts
close: () => void;
```

Defined in: [packages/core/src/watch/file-watcher.ts:25](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L25)

###### Returns

`void`

---

### FileWatcherOptions

Defined in: [packages/core/src/watch/file-watcher.ts:15](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L15)

#### Properties

##### exclude

```ts
exclude: string[];
```

Defined in: [packages/core/src/watch/file-watcher.ts:19](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L19)

Directory names or absolute paths to skip while walking.

##### files

```ts
files: WatchedFile[];
```

Defined in: [packages/core/src/watch/file-watcher.ts:16](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L16)

##### globs

```ts
globs: WatchedGlob[];
```

Defined in: [packages/core/src/watch/file-watcher.ts:17](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L17)

##### onChange

```ts
onChange: (paths) => void;
```

Defined in: [packages/core/src/watch/file-watcher.ts:21](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L21)

Called with the raw changed paths; debouncing is up to the caller.

###### Parameters

###### paths

`string`[]

###### Returns

`void`

## Functions

### createFileWatcher()

```ts
function createFileWatcher(options): FileWatcher;
```

Defined in: [packages/core/src/watch/file-watcher.ts:75](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/file-watcher.ts#L75)

Starts watching files and glob trees.

#### Parameters

##### options

[`FileWatcherOptions`](#filewatcheroptions)

Files, globs, exclusions and the change callback.

#### Returns

[`FileWatcher`](#filewatcher)

A handle to stop every watcher.
